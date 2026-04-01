const UI = {
    currentPage: 'home',
    heroData: null,
    detailData: null,

    /**
     * Switch active page
     */
    switchPage(pageName) {
        // Deactivate all pages
        Utils.$$('.page').forEach(p => p.classList.remove('active'));

        // Activate target page
        const page = document.getElementById(`page-${pageName}`);
        if (page) {
            page.classList.add('active');
            page.classList.add('page-enter');
        }

        // Update nav items
        Utils.$$('.nav-item').forEach(item => {
            item.classList.remove('active');
            if (item.dataset.page === pageName) {
                item.classList.add('active');
            }
        });

        this.currentPage = pageName;

        // Scroll to top
        document.getElementById('main-content').scrollTop = 0;

        // Load page-specific content
        this._loadPageContent(pageName);

        // Set context to content
        Navigation.currentContext = 'content';
    },

    /**
     * Load page content on navigation
     */
    async _loadPageContent(pageName) {
        switch (pageName) {
            case 'home':
                // Already loaded on init
                break;
            case 'search':
                // Focus integrated keyboardk
                setTimeout(function() {
                    VirtualKeyboard.show(
                        function(text) { App.liveSearch(text); },
                        function(text) { App.executeSearch(text); }
                    );
                }, 200);
                break;
            case 'movies':
                await this._loadCategoryPage('movies', 'Movie');
                break;
            case 'series':
                await this._loadCategoryPage('series', 'TvSeries');
                break;
            case 'anime':
                await this._loadCategoryPage('anime', 'Anime');
                break;
            case 'continue':
                this._renderContinueWatching();
                break;
            case 'favorites':
                this._renderFavorites();
                break;
            case 'settings':
                this._renderSettings();
                break;
            case 'browse':
                // Already loaded via openBrowse()
                break;
        }
    },
    
    /**
     * Open Browse page — "Ver Todos" or collections
     */
    openBrowse(title, section, isCollection) {
        // Navigate to browse page
        this.switchPage('browse');
        
        document.getElementById('browse-title').textContent = title || 'Explorar';
        
        // Back button
        var self = this;
        document.getElementById('browse-back-btn').onclick = function() {
            self.switchPage('home');
        };
        
        // Build genre tabs from all saved sections
        var genresContainer = document.getElementById('browse-genres');
        genresContainer.innerHTML = '';
        
        // "Todos" tab
        var allTab = Utils.createElement('button', {
            className: 'genre-tab active focusable',
            textContent: 'Todos'
        });
        allTab.onclick = function() {
            self._browseFilter('all', section, title);
            Utils.$$('.genre-tab', genresContainer).forEach(function(t) { t.classList.remove('active'); });
            allTab.classList.add('active');
        };
        genresContainer.appendChild(allTab);
        
        // Only load other category tabs if this is NOT a specific collection
        if (!isCollection && this._homeSections) {
            this._homeSections.forEach(function(s) {
                var tabName = s.name
                    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]/gu, '')
                    .trim();
                var tab = Utils.createElement('button', {
                    className: 'genre-tab focusable',
                    textContent: tabName
                });
                tab.onclick = function() {
                    self._browseFilter('section', s, tabName);
                    Utils.$$('.genre-tab', genresContainer).forEach(function(t) { t.classList.remove('active'); });
                    tab.classList.add('active');
                };
                genresContainer.appendChild(tab);
            });
        }
        
        // Load items
        this._browseFilter('all', section, title);
    },
    
    /**
     * Filter browse grid
     */
    _browseFilter(mode, section, title) {
        var grid = document.getElementById('browse-grid');
        grid.innerHTML = '';
        
        var items = [];
        
        if (mode === 'all' && section && section.items) {
            items = section.items;
        } else if (mode === 'section' && section && section.items) {
            items = section.items;
        } else if (mode === 'all' && this._homeSections) {
            // Combine all sections
            var seen = {};
            this._homeSections.forEach(function(s) {
                if (s.items) {
                    s.items.forEach(function(item) {
                        if (!seen[item.id]) {
                            items.push(item);
                            seen[item.id] = true;
                        }
                    });
                }
            });
        }
        
        if (items.length === 0) {
            grid.innerHTML = '<div class="empty-state"><p>Nenhum conteúdo encontrado</p></div>';
            return;
        }
        
        var self = this;
        items.forEach(function(item) {
            grid.appendChild(self._createCard(item));
        });
        
        // Update title
        document.getElementById('browse-title').textContent = title || 'Explorar';
        
        // Scroll to top
        document.getElementById('main-content').scrollTop = 0;
    },

    /**
     * Load movies/series/anime category page with genre tabs
     */
    async _loadCategoryPage(pageId, type) {
        var grid = document.getElementById(pageId + '-grid');
        var genresBar = document.getElementById(pageId + '-genres');
        
        // Movie genres
        var movieGenres = [
            { id: 'all', name: 'Todos' },
            { id: '28', name: 'Ação' },
            { id: '12', name: 'Aventura' },
            { id: '16', name: 'Animação' },
            { id: '35', name: 'Comédia' },
            { id: '80', name: 'Crime' },
            { id: '99', name: 'Documentário' },
            { id: '18', name: 'Drama' },
            { id: '14', name: 'Fantasia' },
            { id: '27', name: 'Terror' },
            { id: '10749', name: 'Romance' },
            { id: '878', name: 'Ficção Científica' },
            { id: '53', name: 'Suspense' },
            { id: '10752', name: 'Guerra' },
        ];
        
        // TV genres
        var tvGenres = [
            { id: 'all', name: 'Todos' },
            { id: '10759', name: 'Ação & Aventura' },
            { id: '16', name: 'Animação' },
            { id: '35', name: 'Comédia' },
            { id: '80', name: 'Crime' },
            { id: '99', name: 'Documentário' },
            { id: '18', name: 'Drama' },
            { id: '10765', name: 'Sci-Fi & Fantasia' },
            { id: '10766', name: 'Novela' },
            { id: '10768', name: 'Guerra & Política' },
            { id: '9648', name: 'Mistério' },
            { id: '10751', name: 'Família' },
        ];
        
        var genres = type === 'Movie' ? movieGenres : tvGenres;
        var self = this;
        
        // Save state for load more
        this['_' + pageId + 'Genre'] = 'all';
        this['_' + pageId + 'Page'] = 1;
        
        // Build genre tabs
        if (genresBar) {
            genresBar.innerHTML = '';
            genres.forEach(function(g) {
                var tab = Utils.createElement('button', {
                    className: 'genre-tab focusable' + (g.id === 'all' ? ' active' : ''),
                    textContent: g.name
                });
                tab.onclick = function() {
                    // Update active
                    Utils.$$('.genre-tab', genresBar).forEach(function(t) { t.classList.remove('active'); });
                    tab.classList.add('active');
                    // Reset and load
                    self['_' + pageId + 'Genre'] = g.id;
                    self['_' + pageId + 'Page'] = 1;
                    self._loadGenreContent(pageId, type, g.id, 1, false);
                };
                genresBar.appendChild(tab);
            });
        }
        
        // Load More button
        var moreBtn = document.getElementById(pageId + '-more-btn');
        if (moreBtn) {
            moreBtn.onclick = function() {
                var currentPage = self['_' + pageId + 'Page'] + 1;
                self['_' + pageId + 'Page'] = currentPage;
                self._loadGenreContent(pageId, type, self['_' + pageId + 'Genre'], currentPage, true);
            };
        }
        
        // Initial load
        await this._loadGenreContent(pageId, type, 'all', 1, false);
    },
    
    /**
     * Load content for a specific genre
     */
    async _loadGenreContent(pageId, type, genreId, page, append) {
        var grid = document.getElementById(pageId + '-grid');
        if (!grid) return;
        
        if (!append) {
            // Show skeletons
            grid.innerHTML = '';
            for (var i = 0; i < 20; i++) {
                grid.appendChild(Utils.createElement('div', { className: 'skeleton skeleton-card' }));
            }
        }
        
        // Fetch from TMDB by genre
        var tmdb = Providers.registry.find(function(p) { return p.id === 'tmdb'; });
        var items = [];
        
        if (tmdb) {
            if (type === 'Movie') {
                items = await tmdb.getMoviesByGenre(genreId, page);
            } else if (type === 'TvSeries') {
                items = await tmdb.getSeriesByGenre(genreId, page);
            }
        }
        
        if (!append) grid.innerHTML = '';
        
        if (items.length === 0 && !append) {
            grid.innerHTML = '<div class="empty-state"><p>Nenhum conteúdo encontrado</p></div>';
            return;
        }
        
        var self = this;
        items.forEach(function(item) {
            grid.appendChild(self._createCard(item));
        });
        
        // Scroll to top if new filter
        if (!append) {
            document.getElementById('main-content').scrollTop = 0;
        }
    },

    /**
     * Render homepage content rows
     */
    renderHomeRows(sections) {
        const container = document.getElementById('content-rows');
        container.innerHTML = '';
        
        // Save sections for "Ver Todos" functionality
        this._homeSections = sections;

        sections.forEach((section, index) => {
            if (!section.items || section.items.length === 0) return;

            const row = Utils.createElement('div', { className: 'content-row' });

            // Header — Clean title (remove TODOS os emojis/símbolos que ficam feios na TV)
            var cleanName = section.name
                .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]/gu, '')
                .trim();
            
            // "Ver Todos" button
            var seeAllBtn = Utils.createElement('button', {
                className: 'row-see-all focusable',
                innerHTML: 'Ver Todos <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>'
            });
            var sectionRef = section;
            var titleRef = cleanName;
            seeAllBtn.onclick = function() {
                UI.openBrowse(titleRef, sectionRef);
            };
            
            const header = Utils.createElement('div', { className: 'row-header' }, [
                Utils.createElement('h3', { className: 'row-title', textContent: cleanName }),
                seeAllBtn
            ]);
            row.appendChild(header);

            // Scrollable row
            const scroll = Utils.createElement('div', { className: 'row-scroll' });
            section.items.forEach(item => {
                scroll.appendChild(this._createCard(item));
            });
            row.appendChild(scroll);

            container.appendChild(row);
        });
    },

    /**
     * Set hero carousel with multiple items
     */
    setHeroCarousel(items) {
        if (!items || items.length === 0) return;

        this.heroItems = items;
        this.heroIndex = 0;
        this.heroData = items[0]; // Current item for play/details buttons

        var slidesContainer = document.getElementById('hero-slides');
        var indicatorsContainer = document.getElementById('hero-indicators');
        if (!slidesContainer || !indicatorsContainer) return;

        // Clear
        slidesContainer.innerHTML = '';
        indicatorsContainer.innerHTML = '';

        // Create slides
        for (var i = 0; i < items.length; i++) {
            var slide = document.createElement('div');
            slide.className = 'hero-slide' + (i === 0 ? ' active' : '');
            if (items[i].backdropUrl) {
                slide.style.backgroundImage = 'url(' + items[i].backdropUrl + ')';
            }
            slidesContainer.appendChild(slide);

            // Indicator
            var indicator = document.createElement('div');
            indicator.className = 'hero-indicator' + (i === 0 ? ' active' : '');
            indicator.innerHTML = '<div class="indicator-fill"></div>';
            indicator.dataset.index = i;
            indicatorsContainer.appendChild(indicator);
        }

        // Update counter
        var totalNum = document.getElementById('hero-total-num');
        if (totalNum) totalNum.textContent = items.length;

        // Set first slide content
        this._updateHeroContent(items[0]);

        // Auto-rotation
        this._startHeroRotation();
    },

    /**
     * Backward compat — single hero item
     */
    setHero(item) {
        if (!item) return;
        this.setHeroCarousel([item]);
    },

    /**
     * Update hero text content for current slide
     */
    _updateHeroContent(item) {
        this.heroData = item;

        var title = document.getElementById('hero-title');
        var desc = document.getElementById('hero-description');
        var meta = document.querySelector('.hero-meta');

        // Fade out
        if (title) title.style.opacity = '0';
        if (desc) desc.style.opacity = '0';
        if (meta) meta.style.opacity = '0';

        var self = this;
        setTimeout(function () {
            // Update content
            if (title) { title.textContent = item.title || 'Sem título'; title.style.opacity = '1'; }
            if (desc) { desc.textContent = Utils.truncate(item.description, 200); desc.style.opacity = '1'; }
            if (meta) meta.style.opacity = '1';

            document.getElementById('hero-year').textContent = item.year || '';
            document.getElementById('hero-rating').textContent = item.rating ? '⭐ ' + item.rating : '';
            document.getElementById('hero-type').textContent = self._formatType(item.type);

            // Rebind buttons
            document.getElementById('hero-play-btn').onclick = function () { App.playItem(item); };
            document.getElementById('hero-info-btn').onclick = function () { self.showDetail(item); };
        }, 400);
    },

    /**
     * Go to specific hero slide
     */
    goToHeroSlide(index) {
        if (!this.heroItems || index < 0 || index >= this.heroItems.length) return;
        if (index === this.heroIndex) return;

        this.heroIndex = index;

        // Update slides
        var slides = document.querySelectorAll('.hero-slide');
        var indicators = document.querySelectorAll('.hero-indicator');

        for (var i = 0; i < slides.length; i++) {
            slides[i].classList.remove('active');
            indicators[i].classList.remove('active');
        }
        slides[index].classList.add('active');
        indicators[index].classList.add('active');

        // Update counter
        var currentNum = document.getElementById('hero-current-num');
        if (currentNum) currentNum.textContent = index + 1;

        // Update content
        this._updateHeroContent(this.heroItems[index]);

        // Reset rotation timer
        this._startHeroRotation();
    },

    /**
     * Next hero slide
     */
    nextHeroSlide() {
        if (!this.heroItems) return;
        var next = (this.heroIndex + 1) % this.heroItems.length;
        this.goToHeroSlide(next);
    },

    /**
     * Previous hero slide
     */
    prevHeroSlide() {
        if (!this.heroItems) return;
        var prev = (this.heroIndex - 1 + this.heroItems.length) % this.heroItems.length;
        this.goToHeroSlide(prev);
    },

    /**
     * Start/restart auto-rotation timer
     */
    _startHeroRotation() {
        if (this._heroTimer) clearInterval(this._heroTimer);
        if (!this.heroItems || this.heroItems.length <= 1) return;

        var self = this;
        this._heroTimer = setInterval(function () {
            self.nextHeroSlide();
        }, 4000); // 4 segundos por slide
    },

    /**
     * Stop hero rotation (when user interacts)
     */
    _stopHeroRotation() {
        if (this._heroTimer) {
            clearInterval(this._heroTimer);
            this._heroTimer = null;
        }
    },

    /**
     * Create a content card element
     */
    _createCard(item, options = {}) {
        const showProgress = options.showProgress || false;
        const progressPercent = options.progress || 0;
        const isContinueWatching = showProgress;
        
        const card = Utils.createElement('div', {
            className: 'content-card focusable' + (isContinueWatching ? ' continue-watching' : ''),
            dataset: {
                item: JSON.stringify({
                    id: item.id,
                    tmdbId: item.tmdbId,
                    malId: item.malId,
                    title: item.title,
                    posterUrl: item.posterUrl,
                    backdropUrl: item.backdropUrl,
                    year: item.year,
                    rating: item.rating,
                    description: item.description,
                    type: item.type,
                    providerId: item.providerId,
                    quality: item.quality,
                    imdbId: item.imdbId
                }),
                navRow: options.navRow || '',
                navCol: options.navCol !== undefined ? options.navCol : ''
            }
        });

        // Rating badge — only show if notable (>= 5.0)
        if (item.rating && parseFloat(item.rating) >= 5.0) {
            card.appendChild(Utils.createElement('div', {
                className: 'card-rating',
                textContent: item.rating
            }));
        }

        // Poster with lazy loading
        const poster = Utils.createElement('img', {
            className: 'card-poster',
            src: item.posterUrl || Utils.createPosterPlaceholder(item.title),
            loading: 'lazy'
        });
        poster.onerror = () => {
            poster.src = Utils.createPosterPlaceholder(item.title);
        };
        card.appendChild(poster);

        // Info
        const info = Utils.createElement('div', { className: 'card-info' }, [
            Utils.createElement('div', { className: 'card-title', textContent: item.title || 'Sem título' }),
            Utils.createElement('div', { className: 'card-subtitle', textContent: `${item.year || ''} ${this._formatType(item.type)}` })
        ]);
        card.appendChild(info);

        // Progress percentage label for Continue Watching
        if (showProgress && progressPercent > 0) {
            const percentLabel = Utils.createElement('div', {
                className: 'progress-percent',
                textContent: Math.round(progressPercent) + '%'
            });
            card.appendChild(percentLabel);
        }

        // Watch progress bar
        let progressData = null;
        if (showProgress && item.progress) {
            progressData = { position: item.progress, duration: 100 };
        } else if (!showProgress) {
            progressData = Storage.getWatchPosition(item.id);
        }
        
        if (progressData && progressData.duration > 0) {
            const percent = showProgress 
                ? progressPercent 
                : (progressData.position / progressData.duration) * 100;
            const progressBar = Utils.createElement('div', { className: 'watch-progress' }, [
                Utils.createElement('div', {
                    className: 'watch-progress-fill',
                    style: { width: `${percent}%` }
                })
            ]);
            card.appendChild(progressBar);
        }

        return card;
    },

    /**
     * Show detail modal
     */
    async showDetail(item) {
        const modal = document.getElementById('detail-modal');
        modal.classList.remove('hidden');
        modal.style.display = ''; // Limpa o backup inline do hideDetail

        // Set basic info immediately
        document.getElementById('detail-title').textContent = item.title || '';
        document.getElementById('detail-year').textContent = item.year || '';
        document.getElementById('detail-rating').textContent = item.rating ? `⭐ ${item.rating}` : '';
        document.getElementById('detail-type').textContent = this._formatType(item.type);
        document.getElementById('detail-description').textContent = item.description || 'Carregando...';

        // Clear sidebar fields initially
        document.getElementById('detail-cast').textContent = '...';
        document.getElementById('detail-genres').textContent = '...';
        document.getElementById('detail-director').textContent = '...';
        document.getElementById('detail-director-box').style.display = 'none'; // hide the box by default if no director

        if (item.backdropUrl) {
            document.getElementById('detail-hero').style.backgroundImage = `url(${item.backdropUrl})`;
        }

        // Set navigation context
        Navigation.setContext('modal');

        // Load full details
        try {
            const fullItem = await Providers.load(item);
            this.detailData = fullItem;

            document.getElementById('detail-description').textContent = fullItem.description || '';
            document.getElementById('detail-duration').textContent = fullItem.duration || '';

            // Update sidebar fields
            if (fullItem.cast) {
                document.getElementById('detail-cast').textContent = fullItem.cast;
            } else {
                document.getElementById('detail-cast').textContent = 'Indisponível';
            }

            if (fullItem.genres) {
                document.getElementById('detail-genres').textContent = fullItem.genres;
            } else {
                document.getElementById('detail-genres').textContent = 'Indisponível';
            }

            if (fullItem.director) {
                document.getElementById('detail-director-box').style.display = 'block';
                document.getElementById('detail-director').textContent = fullItem.director;
            } else {
                document.getElementById('detail-director-box').style.display = 'none';
            }

            // Render episodes with Season grouping
            const episodesContainer = document.getElementById('detail-seasons-container');
            if (fullItem.seasons && fullItem.seasons.length > 0) {
                episodesContainer.classList.remove('hidden');

                const seasonSelector = document.getElementById('season-selector');
                const episodesList = document.getElementById('episodes-list');
                seasonSelector.innerHTML = '';
                episodesList.innerHTML = '';

                // Render specific season method
                const renderSeason = (seasonIndex) => {
                    episodesList.innerHTML = '';
                    const season = fullItem.seasons[seasonIndex];
                    if (!season || !season.episodes) return;

                    // Update active tab style
                    Utils.$$('.season-tab', seasonSelector).forEach((tab, i) => {
                        if (i === seasonIndex) {
                            tab.classList.add('active');
                        } else {
                            tab.classList.remove('active');
                        }
                    });

                    season.episodes.forEach(ep => {
                        const epCard = Utils.createElement('div', {
                            className: 'episode-card focusable',
                            dataset: {
                                episode: JSON.stringify(Object.assign({}, ep, {
                                    tmdbId: fullItem.tmdbId,
                                    imdbId: fullItem.imdbId,
                                    type: fullItem.type,
                                    title: fullItem.title,
                                    providerId: fullItem.providerId
                                }))
                            }
                        }, [
                            Utils.createElement('span', { className: 'episode-number', textContent: `${ep.episodeNumber}` }),
                            Utils.createElement('div', { className: 'episode-info' }, [
                                Utils.createElement('div', { className: 'episode-title', textContent: ep.title }),
                                Utils.createElement('div', { className: 'episode-meta', textContent: `T${ep.seasonNumber} E${ep.episodeNumber}` })
                            ])
                        ]);
                        episodesList.appendChild(epCard);
                    });
                };

                // Add Season Tabs
                fullItem.seasons.forEach((season, index) => {
                    const isSingleSeason = fullItem.seasons.length === 1;
                    const seasonName = season.seasonNumber > 0 ? `Temporada ${season.seasonNumber}` : (isSingleSeason ? 'Episódios' : 'Especiais');

                    const tabBtn = Utils.createElement('button', {
                        className: 'season-tab focusable' + (index === 0 ? ' active' : ''),
                        textContent: seasonName
                    });

                    tabBtn.onclick = () => {
                        renderSeason(index);
                        // Refocus on the first episode after changing seasons usually gives a better ux, 
                        // but let's keep focus on tab so user can browse seasons fast
                    };

                    seasonSelector.appendChild(tabBtn);
                });

                // Default to first season
                renderSeason(0);

            } else {
                if (episodesContainer) episodesContainer.classList.add('hidden');
            }

            // Render Similar Items
            const similarContainer = document.getElementById('detail-similar-container');
            const similarGrid = document.getElementById('detail-similar-grid');
            similarGrid.innerHTML = '';
            
            if (fullItem.similar && fullItem.similar.length > 0) {
                similarContainer.classList.remove('hidden');
                fullItem.similar.forEach(sim => {
                    const card = this._createCard(sim);
                    card.onclick = () => {
                        this.hideDetail();
                        setTimeout(() => this.showDetail(sim), 350); // small delay to allow animation close
                    };
                    similarGrid.appendChild(card);
                });
            } else {
                similarContainer.classList.add('hidden');
            }

            // Favorite button
            const favBtn = document.getElementById('detail-fav-btn');
            const isFav = Storage.isFavorite(fullItem.id);
            favBtn.querySelector('span').textContent = isFav ? 'Remover' : 'Favoritar';
            favBtn.onclick = () => {
                const added = Storage.toggleFavorite(fullItem);
                favBtn.querySelector('span').textContent = added ? 'Remover' : 'Favoritar';
                Utils.showToast(added ? 'Adicionado aos favoritos!' : 'Removido dos favoritos', 'success');
            };

        } catch (e) {
            console.error('[UI] Detail load error:', e);
            Utils.showToast('Erro ao carregar detalhes', 'error');
        }

        // Play button
        document.getElementById('detail-play-btn').onclick = () => {
            App.playItem(this.detailData || item);
        };

        // Close button
        document.getElementById('detail-close-btn').onclick = () => {
            this.hideDetail();
        };

        // Focus first action
        setTimeout(() => Navigation.focusFirst(), 100);
    },

    /**
     * Hide detail modal
     */
    hideDetail() {
        var modal = document.getElementById('detail-modal');
        if (modal) {
            modal.classList.add('hidden');
            modal.style.display = 'none'; // backup contra Tizen WebKit glitch
        }

        var seasons = document.getElementById('detail-seasons-container');
        if (seasons) seasons.classList.add('hidden');

        var sources = document.getElementById('detail-sources');
        if (sources) sources.classList.add('hidden');

        Navigation.restoreContext();
    },

    /**
     * Render search results
     */
    renderSearchResults(items) {
        const grid = document.getElementById('search-results');
        grid.innerHTML = '';

        if (items.length === 0) {
            grid.innerHTML = 
                '<div class="search-empty">' +
                    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
                    '<p>Nenhum resultado encontrado</p>' +
                '</div>';
            return;
        }

        items.forEach(item => {
            grid.appendChild(this._createCard(item));
        });
    },

    /**
     * Render favorites page
     */
    _renderFavorites() {
        const grid = document.getElementById('favorites-grid');
        const favorites = StorageManager.getFavorites();

        grid.innerHTML = '';

        if (favorites.length === 0) {
            grid.innerHTML = `
                <div class="empty-state">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="64" height="64">
                        <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/>
                    </svg>
                    <p>Nenhum favorito adicionado</p>
                </div>
            `;
            return;
        }

        favorites.forEach(item => {
            grid.appendChild(this._createCard(item));
        });
    },

    /**
     * Render Continue Watching page
     */
    _renderContinueWatching() {
        const grid = document.getElementById('continue-watching-grid');
        const continueWatching = StorageManager.getContinueWatching();

        grid.innerHTML = '';

        if (continueWatching.length === 0) {
            grid.innerHTML = `
                <div class="empty-state">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="64" height="64">
                        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                    </svg>
                    <p>Nenhum conteúdo em andamento</p>
                    <p style="font-size: 14px; color: var(--text-tertiary); margin-top: 8px;">Assista algo e retome de onde parou!</p>
                </div>
            `;
            return;
        }

        continueWatching.forEach((item, index) => {
            const progress = item.watchPosition / item.watchDuration * 100;
            const card = this._createCard(item, {
                showProgress: true,
                progress: progress,
                navRow: 'continue',
                navCol: index
            });
            grid.appendChild(card);
        });
    },

    /**
     * Render settings page
     */
    _renderSettings() {
        const providersList = document.getElementById('providers-list');
        providersList.innerHTML = '';

        Providers.registry.forEach(provider => {
            const isEnabled = Storage.isProviderEnabled(provider.id);
            const card = Utils.createElement('div', {
                className: 'provider-card focusable',
            }, [
                Utils.createElement('div', { className: 'provider-info' }, [
                    Utils.createElement('div', {
                        className: 'provider-icon',
                        textContent: provider.name[0].toUpperCase()
                    }),
                    Utils.createElement('div', {}, [
                        Utils.createElement('div', { className: 'provider-name', textContent: provider.name }),
                        Utils.createElement('div', { className: 'provider-url', textContent: provider.mainUrl })
                    ])
                ]),
                Utils.createElement('div', { className: 'provider-status' }, [
                    Utils.createElement('div', {
                        className: `status-dot ${isEnabled ? 'active' : 'inactive'}`
                    }),
                    Utils.createElement('div', {
                        className: `toggle-switch ${isEnabled ? 'active' : ''}`
                    })
                ])
            ]);

            card.onclick = () => {
                const newState = !Storage.isProviderEnabled(provider.id);
                Storage.setProviderEnabled(provider.id, newState);
                this._renderSettings();
                Utils.showToast(
                    `${provider.name} ${newState ? 'ativado' : 'desativado'}`,
                    newState ? 'success' : 'info'
                );
            };

            providersList.appendChild(card);
        });
    },

    /**
     * Show sources for an item
     */
    renderSources(sources, titleContext = '') {
        const container = document.getElementById('detail-sources');
        const list = document.getElementById('sources-list');
        container.classList.remove('hidden');
        list.innerHTML = '';

        if (sources.length === 0) {
            list.innerHTML = '<p style="color: var(--text-tertiary); padding: 16px;">Nenhuma fonte encontrada</p>';
            return;
        }

        sources.forEach(source => {
            const item = Utils.createElement('div', {
                className: 'source-item focusable',
                dataset: {
                    source: JSON.stringify(Object.assign({}, source, {
                        title: source.title || titleContext || ''
                    }))
                }
            }, [
                Utils.createElement('span', { className: 'source-name', textContent: source.name }),
                Utils.createElement('span', { className: 'source-quality', textContent: source.quality || 'HD' })
            ]);
            list.appendChild(item);
        });
    },

    /**
     * Format content type
     */
    _formatType(type) {
        const types = {
            Movie: 'Filme',
            TvSeries: 'Série',
            Anime: 'Anime',
            Cartoon: 'Desenho',
            OVA: 'OVA',
        };
        return types[type] || type || '';
    }
};
