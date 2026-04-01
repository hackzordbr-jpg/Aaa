/**
 * CloudStream TV — Main Application Controller
 * Bootstraps the app, coordinates modules, handles lifecycle
 * 
 * IMPROVEMENTS:
 * - Continue Watching section
 * - History tracking
 * - Better error handling
 * - Optimized loading states
 */

const App = {
    isReady: false,
    searchDebounce: null,
    _isSearching: false,
    _currentEpisode: null,
    _loaderInterval: null,

    /**
     * Initialize the application
     */
    async init() {
        console.log('[App] CloudStream TV starting...');

        try {
            // Initialize modules
            Navigation.init();
            VirtualKeyboard.init();
            PlayerModule.init();
            Providers.init();
            StorageManager.init();

            // Setup event listeners FIRST
            this._setupEventListeners();

            // Hide splash, show app IMMEDIATELY (don't wait for API)
            this._showApp();

            this.isReady = true;
            console.log('[App] Ready!');

            // Load homepage content in BACKGROUND (non-blocking)
            this._loadHomepage().catch(err => {
                console.error('[App] Homepage load error:', err);
            });

        } catch (error) {
            console.error('[App] Init error:', error);
            this._showApp();
        }
    },

    /**
     * Load homepage content with Continue Watching section
     */
    async _loadHomepage() {
        try {
            // Show loading skeletons
            const container = document.getElementById('content-rows');
            container.innerHTML = '';
            
            // FIRST: Add "Continue Watching" row if there's history
            const continueWatching = StorageManager.getContinueWatching();
            if (continueWatching && continueWatching.length > 0) {
                const continueRow = this._createContinueWatchingRow(continueWatching);
                container.appendChild(continueRow);
            }
            
            for (let i = 0; i < 3; i++) {
                const row = Utils.createElement('div', { className: 'content-row loading-row' });
                row.appendChild(Utils.createElement('div', { className: 'row-header' }, [
                    Utils.createElement('div', { className: 'skeleton', style: { width: '200px', height: '24px', borderRadius: '6px' } })
                ]));
                const scroll = Utils.createElement('div', { className: 'row-scroll' });
                for (let j = 0; j < 8; j++) {
                    scroll.appendChild(Utils.createElement('div', { className: 'skeleton skeleton-card' }));
                }
                row.appendChild(scroll);
                container.appendChild(row);
            }

            // Fetch data from providers
            const sections = await Providers.getHomePage();

            if (sections.length > 0) {
                // Set hero carousel from first 7 trending items
                const firstSection = sections[0];
                if (firstSection && firstSection.items && firstSection.items.length > 0) {
                    const heroItems = firstSection.items.slice(0, 7);
                    
                    // Load details for each hero item in parallel with timeout
                    const heroPromises = heroItems.map(async (item) => {
                        try {
                            return await Promise.race([
                                Providers.load(item),
                                new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 5000))
                            ]);
                        } catch (e) {
                            console.warn('[App] Hero item load failed:', e.message);
                            return item; // fallback to basic info
                        }
                    });
                    
                    const loadedHeroes = await Promise.all(heroPromises);
                    // Filter to only items with backdrop images
                    const validHeroes = loadedHeroes.filter(h => h && h.backdropUrl);
                    
                    if (validHeroes.length > 0) {
                        UI.setHeroCarousel(validHeroes);
                    } else {
                        UI.setHero(heroItems[0]);
                    }
                }

                // Render rows
                UI.renderHomeRows(sections);
                
                // ADD: Recently Added row at the end
                this._addRecentlyAddedRow();
            } else {
                container.innerHTML = `
                    <div class="empty-state" style="margin-top: 48px;">
                        <p>Não foi possível carregar conteúdo</p>
                        <p style="font-size: 14px; margin-top: 8px;">Verifique sua conexão com a internet</p>
                    </div>
                `;
            }
        } catch (error) {
            console.error('[App] Homepage load error:', error);
            Utils.showToast('Erro ao carregar conteúdo. Verifique sua conexão.', 'error');
        }
    },
    
    /**
     * Create Continue Watching row
     */
    _createContinueWatchingRow(items) {
        const row = Utils.createElement('div', { className: 'content-row' });
        row.innerHTML = `
            <div class="row-header">
                <h3 class="row-title">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20" style="vertical-align:middle;margin-right:8px;">
                        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                    </svg>
                    Continuar Assistindo
                </h3>
            </div>
            <div class="row-scroll" id="continue-watching-row"></div>
        `;
        
        const scrollContainer = row.querySelector('.row-scroll');
        items.forEach((item, index) => {
            const card = UI.createContentCard(item, {
                showProgress: true,
                progress: item.progress || 0,
                navRow: 'continue',
                navCol: index
            });
            scrollContainer.appendChild(card);
        });
        
        return row;
    },
    
    /**
     * Add Recently Added row
     */
    _addRecentlyAddedRow() {
        // This will be populated with fresh content from providers
        console.log('[App] Recently Added row will be populated');
    },

    /**
     * Load a specific brand collection and display in Browse Grid
     */
    async loadBrandCollection(collectionId, title) {
        Utils.showToast(`Carregando coleção ${title}...`, 'info');
        
        try {
            // we grab the TMDB provider
            const tmdb = Providers.registry.find(p => p.id === 'tmdb');
            if (!tmdb) return;
            
            const req = await tmdb._fetch('/collection/' + collectionId);
            if (req && req.parts) {
                const items = req.parts.map(r => tmdb._mapMovie(r));
                
                // create a mock section for the collection
                const section = {
                    name: title,
                    items: items
                };
                
                // Open Browse with the mock section, passing isCollection=true
                UI.openBrowse(title, section, true);
            } else {
                Utils.showToast('Coleção indisponível no momento', 'error');
            }
        } catch (e) {
            console.error('[App] Brand collection load error:', e);
            Utils.showToast('Erro ao carregar coleção', 'error');
        }
    },

    /**
     * Setup event listeners
     */
    _setupEventListeners() {
        // Hero play button
        document.getElementById('hero-play-btn').addEventListener('click', () => {
            if (UI.heroData) this.playItem(UI.heroData);
        });

        // Player controls — todos os botões com feedback robusto
        document.getElementById('player-play-pause-btn').addEventListener('click', () => {
            PlayerModule.togglePlayPause();
        });

        document.getElementById('player-rewind-btn').addEventListener('click', () => {
            PlayerModule.seek(-10);
            Utils.showToast('⏪ -10s', 'info');
        });

        document.getElementById('player-forward-btn').addEventListener('click', () => {
            PlayerModule.seek(10);
            Utils.showToast('⏩ +10s', 'info');
        });

        document.getElementById('player-back-btn').addEventListener('click', () => {
            Navigation._goBack();
        });

        // Próximo e Anterior Episódio
        document.getElementById('player-next-ep-btn').addEventListener('click', () => {
            this.playNextEpisode();
        });

        document.getElementById('player-prev-ep-btn').addEventListener('click', () => {
            this.playPrevEpisode();
        });

        // Brand Hub Collections
        const brandCards = document.querySelectorAll('.brand-hub-card');
        brandCards.forEach((card) => {
            card.addEventListener('click', () => {
                const id = card.getAttribute('data-collection-id');
                const title = card.getAttribute('data-title');
                if (id && title) {
                    this.loadBrandCollection(id, title);
                }
            });
        });

        // Initial focus on navbar
        setTimeout(() => {
            Navigation.currentContext = 'content';
            Navigation.focusFirst();
        }, 500);
        
        // Topnav scroll effect — solid background when scrolled
        var mainContent = document.getElementById('main-content');
        var topnav = document.getElementById('topnav');
        if (mainContent && topnav) {
            mainContent.addEventListener('scroll', function() {
                if (mainContent.scrollTop > 50) {
                    topnav.classList.add('scrolled');
                } else {
                    topnav.classList.remove('scrolled');
                }
            });
        }
    },

    /**
     * Show the main app and hide splash
     */
    _showApp() {
        setTimeout(() => {
            const splash = document.getElementById('splash-screen');
            if (splash) {
                splash.classList.add('fade-out');
                setTimeout(() => {
                    splash.classList.add('hidden');
                    document.getElementById('app').classList.remove('hidden');
                }, 600);
            } else {
                document.getElementById('app').classList.remove('hidden');
            }
        }, 1000);
    },

    /**
     * Play a content item — shows loading screen with auto-play
     */
    _isSearching: false,

    async playItem(item) {
        // Previne double-call
        if (this._isSearching) {
            console.log('[App] Já buscando, ignorando...');
            return;
        }
        this._isSearching = true;

        // Mostra tela de loading fullscreen
        this._showStreamLoader(item.title || 'Carregando...');

        try {
            const links = await Providers.loadLinks(item);
            this._isSearching = false;

            if (!links || links.length === 0) {
                this._updateStreamLoader('error', '❌ Nenhuma fonte encontrada');
                setTimeout(() => this._hideStreamLoader(), 3000);
                return;
            }

            // Encontrou! Auto-play após breve feedback
            PlayerModule.currentItem = item;
            const best = links[0];

            // Mostra "encontrado" por 1.5s e inicia
            this._updateStreamLoader('success', '✅ Stream encontrado! Iniciando...');
            
            setTimeout(function() {
                App._hideStreamLoader();
                PlayerModule.play(best, item.title, '');
            }, 1500);

        } catch (error) {
            this._isSearching = false;
            console.error('[App] Play error:', error);
            this._updateStreamLoader('error', '❌ Erro ao buscar fontes');
            setTimeout(() => this._hideStreamLoader(), 3000);
        }
    },

    /**
     * Show fullscreen stream loading overlay
     */
    _showStreamLoader(title) {
        // Remove anterior se existir
        var old = document.getElementById('stream-loader');
        if (old) old.remove();

        var overlay = document.createElement('div');
        overlay.id = 'stream-loader';
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.95);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;';

        overlay.innerHTML = `
            <div style="text-align:center;max-width:600px;">
                <div id="loader-spinner" style="width:80px;height:80px;border:4px solid rgba(108,99,255,0.2);border-top:4px solid #6C63FF;border-radius:50%;animation:spin 1s linear infinite;margin:0 auto 32px;"></div>
                <h2 style="color:white;font-size:28px;font-weight:700;margin:0 0 12px;">${title}</h2>
                <p id="loader-status" style="color:rgba(255,255,255,0.7);font-size:18px;margin:0 0 24px;">🔍 Buscando links disponíveis...</p>
                <div id="loader-dots" style="display:flex;gap:8px;justify-content:center;">
                    <span style="width:8px;height:8px;background:#6C63FF;border-radius:50%;animation:pulse 1.5s ease infinite;"></span>
                    <span style="width:8px;height:8px;background:#6C63FF;border-radius:50%;animation:pulse 1.5s ease 0.3s infinite;"></span>
                    <span style="width:8px;height:8px;background:#6C63FF;border-radius:50%;animation:pulse 1.5s ease 0.6s infinite;"></span>
                </div>
                <div id="loader-action" style="margin-top:32px;display:none;"></div>
            </div>
            <style>
                @keyframes spin { to { transform: rotate(360deg); } }
                @keyframes pulse { 0%,100% { opacity:0.3;transform:scale(0.8); } 50% { opacity:1;transform:scale(1.2); } }
                #stream-play-btn:focus, #stream-play-btn:hover {
                    background: linear-gradient(135deg, #7B73FF, #F050FF) !important;
                    transform: scale(1.1);
                    box-shadow: 0 0 40px rgba(108,99,255,0.6);
                }
            </style>
        `;

        document.body.appendChild(overlay);

        // Auto-update status messages
        this._loaderInterval = setInterval(function() {
            var el = document.getElementById('loader-status');
            if (!el) return;
            var msgs = [
                '🔍 Buscando links disponíveis...',
                '🌐 Conectando aos servidores...',
                '🎬 Procurando melhor qualidade...',
                '⏳ Aguarde, pode levar alguns segundos...',
                '🔗 Interceptando stream...',
            ];
            var idx = Math.floor(Math.random() * msgs.length);
            el.textContent = msgs[idx];
        }, 4000);
    },

    /**
     * Update stream loader status
     */
    _updateStreamLoader(type, message) {
        var el = document.getElementById('loader-status');
        if (el) {
            el.textContent = message;
            el.style.color = type === 'error' ? '#ff6b6b' : type === 'success' ? '#4ade80' : 'rgba(255,255,255,0.7)';
        }
        var spinner = document.getElementById('loader-spinner');
        if (spinner && type === 'error') spinner.style.display = 'none';
        var dots = document.getElementById('loader-dots');
        if (dots && type === 'error') dots.style.display = 'none';
        if (this._loaderInterval) clearInterval(this._loaderInterval);
    },

    /**
     * Show "Play Ready" state with big play button
     */
    _showPlayReady(title, stream, onPlay) {
        if (this._loaderInterval) clearInterval(this._loaderInterval);

        var spinner = document.getElementById('loader-spinner');
        if (spinner) spinner.style.display = 'none';
        var dots = document.getElementById('loader-dots');
        if (dots) dots.style.display = 'none';

        var status = document.getElementById('loader-status');
        if (status) {
            status.textContent = '✅ Stream encontrado!';
            status.style.color = '#4ade80';
        }

        var action = document.getElementById('loader-action');
        if (action) {
            action.style.display = 'block';
            action.innerHTML = `
                <p style="color:rgba(255,255,255,0.5);font-size:14px;margin:0 0 20px;">${stream.name || 'HD'} — ${stream.quality || 'Auto'}</p>
                <button id="stream-play-btn" style="
                    width:120px;height:120px;border-radius:50%;border:none;cursor:pointer;
                    background:linear-gradient(135deg,#6C63FF,#E040FB);
                    display:flex;align-items:center;justify-content:center;margin:0 auto;
                    transition:all 0.3s ease;box-shadow:0 0 30px rgba(108,99,255,0.4);
                ">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                </button>
                <p style="color:rgba(255,255,255,0.4);font-size:13px;margin-top:16px;">Pressione para reproduzir</p>
            `;

            var btn = document.getElementById('stream-play-btn');
            if (btn) {
                btn.addEventListener('click', function() { onPlay(); });
                btn.focus();
            }
        }
    },

    /**
     * Hide stream loader
     */
    _hideStreamLoader() {
        if (this._loaderInterval) clearInterval(this._loaderInterval);
        var el = document.getElementById('stream-loader');
        if (el) el.remove();
    },

    /**
     * Play a specific episode
     */
    async playEpisode(episode) {
        // Salva contexto do episódio atual para Next/Prev
        this._currentEpisode = episode;
        this._updateEpisodeNavButtons();

        // Mostra tela de loading
        var epTitle = episode.title + ' - T' + episode.seasonNumber + 'E' + episode.episodeNumber;
        this._showStreamLoader(epTitle);

        try {
            const links = await Providers.loadLinks(episode);

            if (links.length === 0) {
                this._updateStreamLoader('error', '❌ Nenhuma fonte encontrada');
                setTimeout(() => this._hideStreamLoader(), 3000);
                return;
            }

            var self = this;
            PlayerModule.currentItem = episode;

            this._updateStreamLoader('success', '✅ Stream encontrado! Iniciando...');
            setTimeout(function() {
                self._hideStreamLoader();
                PlayerModule.play(
                    links[0],
                    episode.title,
                    'T' + episode.seasonNumber + ' E' + episode.episodeNumber
                );
                self._updateEpisodeNavButtons();
            }, 1200);

        } catch (error) {
            console.error('[App] Episode play error:', error);
            this._updateStreamLoader('error', '❌ Erro ao buscar fontes');
            setTimeout(() => this._hideStreamLoader(), 3000);
        }
    },

    /**
     * Update Next/Prev episode buttons in the player
     */
    _updateEpisodeNavButtons() {
        var prevBtn = document.getElementById('player-prev-ep-btn');
        var nextBtn = document.getElementById('player-next-ep-btn');
        var nextHint = document.getElementById('player-next-hint');
        var nextHintTitle = document.getElementById('next-ep-hint-title');

        if (!this._currentEpisode || !UI.detailData || !UI.detailData.seasons) {
            if (prevBtn) prevBtn.classList.add('disabled');
            if (nextBtn) nextBtn.classList.add('disabled');
            if (nextHint) nextHint.style.visibility = 'hidden';
            return;
        }

        var ep = this._currentEpisode;
        var seasons = UI.detailData.seasons;
        var currentSeason = null;
        var epIndex = -1;

        // Acha a season e o index do episódio atual
        for (var s = 0; s < seasons.length; s++) {
            var episodes = seasons[s].episodes;
            if (!episodes) continue;
            for (var e = 0; e < episodes.length; e++) {
                if (episodes[e].seasonNumber == ep.seasonNumber && episodes[e].episodeNumber == ep.episodeNumber) {
                    currentSeason = seasons[s];
                    epIndex = e;
                    break;
                }
            }
            if (currentSeason) break;
        }

        if (!currentSeason || epIndex === -1) {
            if (prevBtn) prevBtn.classList.add('disabled');
            if (nextBtn) nextBtn.classList.add('disabled');
            if (nextHint) nextHint.style.visibility = 'hidden';
            return;
        }

        var hasPrev = epIndex > 0;
        var hasNext = epIndex < currentSeason.episodes.length - 1;

        if (prevBtn) {
            if (hasPrev) prevBtn.classList.remove('disabled');
            else prevBtn.classList.add('disabled');
        }

        if (nextBtn) {
            if (hasNext) nextBtn.classList.remove('disabled');
            else nextBtn.classList.add('disabled');
        }

        // Mostra hint do próximo episódio
        if (hasNext && nextHint && nextHintTitle) {
            var nextEp = currentSeason.episodes[epIndex + 1];
            nextHintTitle.textContent = 'E' + nextEp.episodeNumber + ' — ' + (nextEp.title || '');
            nextHint.style.visibility = 'visible';
        } else if (nextHint) {
            nextHint.style.visibility = 'hidden';
        }
    },

    /**
     * Play next episode
     */
    playNextEpisode() {
        if (!this._currentEpisode || !UI.detailData || !UI.detailData.seasons) {
            Utils.showToast('Nenhum episódio seguinte', 'info');
            return;
        }

        var ep = this._currentEpisode;
        var seasons = UI.detailData.seasons;

        for (var s = 0; s < seasons.length; s++) {
            var episodes = seasons[s].episodes;
            if (!episodes) continue;
            for (var e = 0; e < episodes.length; e++) {
                if (episodes[e].seasonNumber == ep.seasonNumber && episodes[e].episodeNumber == ep.episodeNumber) {
                    if (e + 1 < episodes.length) {
                        var nextEp = Object.assign({}, episodes[e + 1], {
                            tmdbId: UI.detailData.tmdbId,
                            imdbId: UI.detailData.imdbId,
                            type: UI.detailData.type,
                            title: UI.detailData.title,
                            providerId: UI.detailData.providerId
                        });
                        PlayerModule.stop();
                        Utils.showToast('⏭ Próximo: E' + nextEp.episodeNumber, 'info');
                        setTimeout(() => this.playEpisode(nextEp), 500);
                        return;
                    }
                }
            }
        }
        Utils.showToast('Último episódio da temporada', 'info');
    },

    /**
     * Play previous episode
     */
    playPrevEpisode() {
        if (!this._currentEpisode || !UI.detailData || !UI.detailData.seasons) {
            Utils.showToast('Nenhum episódio anterior', 'info');
            return;
        }

        var ep = this._currentEpisode;
        var seasons = UI.detailData.seasons;

        for (var s = 0; s < seasons.length; s++) {
            var episodes = seasons[s].episodes;
            if (!episodes) continue;
            for (var e = 0; e < episodes.length; e++) {
                if (episodes[e].seasonNumber == ep.seasonNumber && episodes[e].episodeNumber == ep.episodeNumber) {
                    if (e - 1 >= 0) {
                        var prevEp = Object.assign({}, episodes[e - 1], {
                            tmdbId: UI.detailData.tmdbId,
                            imdbId: UI.detailData.imdbId,
                            type: UI.detailData.type,
                            title: UI.detailData.title,
                            providerId: UI.detailData.providerId
                        });
                        PlayerModule.stop();
                        Utils.showToast('⏮ Anterior: E' + prevEp.episodeNumber, 'info');
                        setTimeout(() => this.playEpisode(prevEp), 500);
                        return;
                    }
                }
            }
        }
        Utils.showToast('Primeiro episódio da temporada', 'info');
    },

    /**
     * Live search (as user types)
     */
    liveSearch: Utils.debounce(async function (query) {
        if (!query || query.length < 2) {
            UI.renderSearchResults([]);
            return;
        }

        try {
            const results = await Providers.search(query);
            UI.renderSearchResults(results);
        } catch (e) {
            console.error('[App] Search error:', e);
        }
    }, 400),

    /**
     * Execute search (when user presses Search button)
     */
    async executeSearch(query) {
        if (!query || query.trim().length === 0) return;

        Storage.addSearchQuery(query);

        Utils.showToast(`Buscando "${query}"...`, 'info');

        try {
            const results = await Providers.search(query);
            UI.renderSearchResults(results);

            if (results.length === 0) {
                Utils.showToast('Nenhum resultado encontrado', 'info');
            } else {
                Utils.showToast(`${results.length} resultados encontrados`, 'success');
            }
        } catch (error) {
            console.error('[App] Search error:', error);
            Utils.showToast('Erro na busca', 'error');
        }
    }
};

// ===== Boot the Application =====
document.addEventListener('DOMContentLoaded', () => {
    App.init();
});

// Tizen visibility change handler — protege contra ghost playback
document.addEventListener('visibilitychange', function() {
    if (document.hidden) {
        // App vai pro background — pausa o player
        if (PlayerModule.isPlaying) {
            PlayerModule.togglePlayPause();
        }
    } else {
        // App VOLTOU do background/standby
        console.log('[App] Voltou do standby. Context:', Navigation.currentContext);
        
        // Se NÃO estamos no player, mata qualquer vídeo fantasma
        if (Navigation.currentContext !== 'player') {
            var video = document.getElementById('video-player');
            if (video && video.src) {
                console.log('[App] Matando vídeo fantasma do standby');
                video.pause();
                video.removeAttribute('src');
                video.load();
            }
            
            // Esconde overlay do player se tiver visível
            var overlay = document.getElementById('player-overlay');
            if (overlay && !overlay.classList.contains('hidden')) {
                overlay.classList.add('hidden');
            }
            
            // Se tem modal zumbi na tela (visível mas contexto não é modal), esconde
            if (Navigation.currentContext !== 'modal') {
                var modal = document.getElementById('detail-modal');
                if (modal && !modal.classList.contains('hidden')) {
                    console.log('[App] Escondendo modal zumbi do standby');
                    modal.classList.add('hidden');
                }
            }
            
            // Restaura foco no contexto atual
            setTimeout(function() {
                Navigation.focusFirst();
            }, 300);
        }
    }
});
