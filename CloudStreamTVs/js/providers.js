/**
 * CloudStream TV — Content Providers
 * Reimplementation of CloudStream provider system for web/Tizen
 * Each provider scrapes content from different sources
 *
 * ─── STREAM BACKEND ──────────────────────────────────────────────────────────
 * Configure the IP of your PC running cloudstream-backend/server.js
 * Example: 'http://192.168.1.100:3001'
 * Leave as empty string to use test streams only.
 * ─────────────────────────────────────────────────────────────────────────────
 */
var BACKEND_URL = 'http://192.168.0.12:3001';


const Providers = {
    registry: [],
    activeProviders: [],

    /**
     * Initialize all providers
     */
    init() {
        // Register built-in providers
        this.register(new TMDBProvider());
        this.register(new AnimeProvider());

        // Filter by enabled status
        this.activeProviders = this.registry.filter(p =>
            Storage.isProviderEnabled(p.id)
        );

        console.log(`[Providers] Initialized ${this.activeProviders.length} active providers`);
    },

    /**
     * Register a new provider
     */
    register(provider) {
        this.registry.push(provider);
    },

    /**
     * Get all active providers
     */
    getActive() {
        return this.activeProviders;
    },

    /**
     * Search across all active providers
     */
    async search(query) {
        const results = [];
        const promises = this.activeProviders.map(async (provider) => {
            try {
                const items = await provider.search(query);
                Array.prototype.push.apply(results, items);
            } catch (e) {
                console.error(`[${provider.name}] Search error:`, e);
            }
        });
        await Promise.all(promises.map(p => p.catch(e => null)));
        return results;
    },

    /**
     * Get homepage content from all providers
     */
    async getHomePage() {
        const sections = [];
        const promises = this.activeProviders.map(async (provider) => {
            try {
                const homeSections = await provider.getMainPage();
                Array.prototype.push.apply(sections, homeSections);
            } catch (e) {
                console.error(`[${provider.name}] Homepage error:`, e);
            }
        });
        await Promise.all(promises.map(p => p.catch(e => null)));
        return sections;
    },

    /**
     * Load detail info from provider
     */
    async load(item) {
        const provider = this.registry.find(p => p.id === item.providerId);
        if (!provider) throw new Error('Provider not found');
        return await provider.load(item);
    },

    /**
     * Load video links
     */
    async loadLinks(item) {
        const provider = this.registry.find(p => p.id === item.providerId);
        if (!provider) throw new Error('Provider not found');
        return await provider.loadLinks(item);
    }
};

/**
 * Base Provider Class — mirrors CloudStream's MainAPI
 */
class BaseProvider {
    constructor() {
        this.id = 'base';
        this.name = 'Base Provider';
        this.mainUrl = '';
        this.lang = 'pt';
        this.supportedTypes = ['Movie', 'TvSeries'];
        this.hasMainPage = false;
    }

    async search(query) { return []; }
    async getMainPage() { return []; }
    async load(item) { return item; }
    async loadLinks(item) { return []; }
}

/**
 * TMDB Provider — Uses The Movie Database API for metadata
 * Provides rich content catalog with posters, descriptions, and ratings
 */
class TMDBProvider extends BaseProvider {
    constructor() {
        super();
        this.id = 'tmdb';
        this.name = 'TMDB';
        this.mainUrl = 'https://api.themoviedb.org/3';
        this.apiKey = '488cc649f0f1d66895eb875ee525c60c';
        this.imageBase = 'https://image.tmdb.org/t/p';
        this.lang = 'pt-BR';
        this.hasMainPage = true;
        this.supportedTypes = ['Movie', 'TvSeries'];
    }

    async _fetch(endpoint, params = {}) {
        // Build query string manually — new URL() can fail on older Tizen engines
        var qs = 'api_key=' + this.apiKey + '&language=' + this.lang;
        var keys = Object.keys(params);
        for (var i = 0; i < keys.length; i++) {
            qs += '&' + encodeURIComponent(keys[i]) + '=' + encodeURIComponent(params[keys[i]]);
        }
        var fullUrl = this.mainUrl + endpoint + '?' + qs;
        try {
            var response = await Utils.fetchWithTimeout(fullUrl);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return await response.json();
        } catch (e) {
            console.error('[TMDB] Fetch error for ' + endpoint + ':', e.message || e);
            return null;
        }
    }

    _mapMovie(item) {
        return {
            id: `tmdb_movie_${item.id}`,
            tmdbId: item.id,
            title: item.title || item.name,
            posterUrl: item.poster_path ? `${this.imageBase}/w342${item.poster_path}` : null,
            backdropUrl: item.backdrop_path ? `${this.imageBase}/original${item.backdrop_path}` : null,
            year: (item.release_date || item.first_air_date || '').substring(0, 4),
            rating: item.vote_average ? item.vote_average.toFixed(1) : null,
            description: item.overview || '',
            type: 'Movie',
            providerId: this.id,
            quality: 'HD'
        };
    }

    _mapSeries(item) {
        return {
            id: `tmdb_tv_${item.id}`,
            tmdbId: item.id,
            title: item.name || item.title,
            posterUrl: item.poster_path ? `${this.imageBase}/w342${item.poster_path}` : null,
            backdropUrl: item.backdrop_path ? `${this.imageBase}/original${item.backdrop_path}` : null,
            year: (item.first_air_date || '').substring(0, 4),
            rating: item.vote_average ? item.vote_average.toFixed(1) : null,
            description: item.overview || '',
            type: 'TvSeries',
            providerId: this.id,
            quality: 'HD'
        };
    }

    async search(query) {
        const data = await this._fetch('/search/multi', { query, page: '1' });
        if (!data || !data.results) return [];
        return data.results
            .filter(r => r.media_type === 'movie' || r.media_type === 'tv')
            .map(r => r.media_type === 'movie' ? this._mapMovie(r) : this._mapSeries(r))
            .slice(0, 20);
    }

    /**
     * Fetch 2 pages from TMDB (40 items total)
     */
    async _fetchPages(endpoint, params) {
        params = params || {};
        var p1 = await this._fetch(endpoint, Object.assign({}, params, { page: '1' }));
        var p2 = await this._fetch(endpoint, Object.assign({}, params, { page: '2' }));
        var results = [];
        if (p1 && p1.results) results = results.concat(p1.results);
        if (p2 && p2.results) results = results.concat(p2.results);
        return results;
    }

    async getMainPage() {
        const sections = [];

        // Trending (2 pages = 40 items)
        const trending = await this._fetchPages('/trending/all/week');
        if (trending.length > 0) {
            sections.push({
                name: '🔥 Em Alta',
                items: trending
                    .filter(r => r.media_type === 'movie' || r.media_type === 'tv')
                    .map(r => r.media_type === 'movie' ? this._mapMovie(r) : this._mapSeries(r))
            });
        }

        // Popular Movies (40)
        const popularMovies = await this._fetchPages('/movie/popular');
        if (popularMovies.length > 0) {
            sections.push({
                name: '🎬 Filmes Populares',
                items: popularMovies.map(r => this._mapMovie(r))
            });
        }

        // Popular TV (40)
        const popularTV = await this._fetchPages('/tv/popular');
        if (popularTV.length > 0) {
            sections.push({
                name: '📺 Séries Populares',
                items: popularTV.map(r => this._mapSeries(r))
            });
        }

        // Top Rated Movies
        const topMovies = await this._fetchPages('/movie/top_rated');
        if (topMovies.length > 0) {
            sections.push({
                name: '⭐ Filmes Mais Bem Avaliados',
                items: topMovies.map(r => this._mapMovie(r))
            });
        }

        // Now Playing
        const nowPlaying = await this._fetchPages('/movie/now_playing');
        if (nowPlaying.length > 0) {
            sections.push({
                name: '🎞️ Em Cartaz',
                items: nowPlaying.map(r => this._mapMovie(r))
            });
        }

        // Top Rated TV
        const topTV = await this._fetchPages('/tv/top_rated');
        if (topTV.length > 0) {
            sections.push({
                name: '🏆 Séries Mais Bem Avaliadas',
                items: topTV.map(r => this._mapSeries(r))
            });
        }

        // Upcoming
        const upcoming = await this._fetchPages('/movie/upcoming');
        if (upcoming.length > 0) {
            sections.push({
                name: '📅 Em Breve',
                items: upcoming.map(r => this._mapMovie(r))
            });
        }

        // Genre sections
        const genreConfigs = [
            { id: '28', name: '💥 Filmes de Ação', type: 'movie' },
            { id: '35', name: '😂 Comédias', type: 'movie' },
            { id: '27', name: '👻 Terror', type: 'movie' },
            { id: '878', name: '🚀 Ficção Científica', type: 'movie' },
            { id: '18', name: '🎭 Séries de Drama', type: 'tv' },
            { id: '16', name: '✨ Animação', type: 'movie' },
            { id: '10749', name: '💕 Romance', type: 'movie' },
            { id: '53', name: '🔪 Suspense', type: 'movie' },
            { id: '10765', name: '🧙 Sci-Fi & Fantasia TV', type: 'tv' },
            { id: '80', name: '🕵️ Crime', type: 'movie' },
        ];

        for (var i = 0; i < genreConfigs.length; i++) {
            var gc = genreConfigs[i];
            var endpoint = gc.type === 'movie' ? '/discover/movie' : '/discover/tv';
            var genreData = await this._fetchPages(endpoint, { with_genres: gc.id, sort_by: 'popularity.desc' });
            if (genreData.length > 0) {
                sections.push({
                    name: gc.name,
                    items: gc.type === 'movie'
                        ? genreData.map(r => this._mapMovie(r))
                        : genreData.map(r => this._mapSeries(r))
                });
            }
        }

        return sections;
    }

    /**
     * Get movies by genre (for category page)
     */
    async getMoviesByGenre(genreId, page) {
        page = page || 1;
        var endpoint = genreId === 'all' ? '/movie/popular' : '/discover/movie';
        var params = genreId === 'all' ? { page: String(page) } : { with_genres: genreId, sort_by: 'popularity.desc', page: String(page) };
        var data = await this._fetch(endpoint, params);
        if (!data || !data.results) return [];
        return data.results.map(r => this._mapMovie(r));
    }

    /**
     * Get series by genre (for category page)
     */
    async getSeriesByGenre(genreId, page) {
        page = page || 1;
        var endpoint = genreId === 'all' ? '/tv/popular' : '/discover/tv';
        var params = genreId === 'all' ? { page: String(page) } : { with_genres: genreId, sort_by: 'popularity.desc', page: String(page) };
        var data = await this._fetch(endpoint, params);
        if (!data || !data.results) return [];
        return data.results.map(r => this._mapSeries(r));
    }

    async load(item) {
        const isMovie = item.type === 'Movie';
        const endpoint = isMovie ? `/movie/${item.tmdbId}` : `/tv/${item.tmdbId}`;
        const detail = await this._fetch(endpoint, { append_to_response: 'credits,external_ids' });

        if (!detail) return item;

        const loaded = Object.assign({}, item, {
            title: detail.title || detail.name,
            description: detail.overview || '',
            year: (detail.release_date || detail.first_air_date || '').substring(0, 4),
            rating: detail.vote_average ? detail.vote_average.toFixed(1) : null,
            duration: isMovie ? (detail.runtime ? `${detail.runtime} min` : '') : `${detail.number_of_seasons} temporadas`,
            genres: (detail.genres || []).map(g => g.name).join(', '),
            cast: detail.credits && detail.credits.cast ? detail.credits.cast.slice(0, 4).map(c => c.name).join(', ') : '',
            director: detail.credits && detail.credits.crew ? (detail.credits.crew.find(c => c.job === 'Director') || {}).name || '' : '',
            backdropUrl: detail.backdrop_path ? `${this.imageBase}/original${detail.backdrop_path}` : item.backdropUrl,
            imdbId: (detail.external_ids ? detail.external_ids.imdb_id : null) || null,
        });

        // Load episodes for TV shows
        if (!isMovie && detail.number_of_seasons) {
            loaded.seasons = [];
            for (let s = 1; s <= Math.min(detail.number_of_seasons, 5); s++) {
                const season = await this._fetch(`/tv/${item.tmdbId}/season/${s}`);
                if (season && season.episodes) {
                    loaded.seasons.push({
                        seasonNumber: s,
                        episodes: season.episodes.map(ep => ({
                            id: `${item.id}_s${s}e${ep.episode_number}`,
                            title: ep.name || `Episódio ${ep.episode_number}`,
                            episodeNumber: ep.episode_number,
                            seasonNumber: s,
                            description: ep.overview || '',
                            stillPath: ep.still_path ? `${this.imageBase}/w300${ep.still_path}` : null,
                            data: item, // Reference to parent
                            providerId: this.id
                        }))
                    });
                }
            }
        }

        // Load similar items
        const similarData = await this._fetch(`${endpoint}/similar`);
        if (similarData && similarData.results) {
            loaded.similar = similarData.results
                .filter(r => r.poster_path) // only items with valid posters
                .slice(0, 12)
                .map(r => isMovie ? this._mapMovie(r) : this._mapSeries(r));
        }

        return loaded;
    }

    async loadLinks(item) {
        var links = [];

        if (!BACKEND_URL) {
            // No backend configured - use demo streams
            return this._demoStreams();
        }

        // Resolve imdbId from TMDB if missing
        var imdbId = item.imdbId || null;
        var tmdbId = item.tmdbId || null;

        if (!imdbId && tmdbId) {
            try {
                var isMovie = item.type === 'Movie';
                var extUrl = 'https://api.themoviedb.org/3/' +
                             (isMovie ? 'movie/' : 'tv/') +
                             tmdbId + '/external_ids?api_key=' + this.apiKey;
                var extResp = await Utils.fetchWithTimeout(extUrl, {}, 8000);
                if (extResp.ok) {
                    var extData = await extResp.json();
                    imdbId = extData.imdb_id || null;
                    console.log('[TMDB] Resolved imdbId:', imdbId);
                }
            } catch (e) {
                console.warn('[TMDB] Could not resolve imdbId:', e.message || e);
            }
        }

        // Call backend v8 — returns ONLY direct playable URLs (M3U8/MP4)
        try {
            var isMovie = item.type === 'Movie';
            var params = 'type=' + item.type +
                         '&season=' + (isMovie ? 0 : (item.seasonNumber || 1)) +
                         '&episode=' + (isMovie ? 0 : (item.episodeNumber || 1));
            if (imdbId) params += '&imdbId=' + imdbId;
            if (tmdbId) params += '&tmdbId=' + tmdbId;

            console.log('[TMDB] Calling backend:', BACKEND_URL + '/api/links?' + params);
            var response = await Utils.fetchWithTimeout(BACKEND_URL + '/api/links?' + params, {}, 90000);
            if (response.ok) {
                var data = await response.json();
                if (data.streams && data.streams.length > 0) {
                    links = data.streams.map(function(s) {
                        return {
                            name: (s.name || 'Stream') + (s.lang ? ' [' + s.lang + ']' : ''),
                            url: s.url,
                            referer: s.referer || '',
                            quality: s.quality || 'HD',
                            streamType: s.type || 'direct'
                        };
                    });
                    console.log('[TMDB] Got ' + links.length + ' direct streams from backend');
                    return links;
                } else {
                    console.log('[TMDB] Backend message:', data.message);
                }
            }
        } catch (e) {
            console.warn('[TMDB] Backend error:', e.message || e);
        }

        // Se nada foi encontrado, retorna vazio (sem fallback pra demos)
        console.log('[TMDB] Nenhum stream encontrado no backend');
        return links;
    }

    _demoStreams() {
        return [
            {
                name: 'HLS Demo',
                url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
                quality: 'HD'
            },
            {
                name: 'MP4 Demo',
                url: 'http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
                quality: '1080p'
            }
        ];
    }
}



/**
 * Anime Provider — Uses Jikan (MyAnimeList) API for anime content
 */
class AnimeProvider extends BaseProvider {
    constructor() {
        super();
        this.id = 'anime_jikan';
        this.name = 'Anime (Jikan)';
        this.mainUrl = 'https://api.jikan.moe/v4';
        this.lang = 'pt';
        this.hasMainPage = true;
        this.supportedTypes = ['Anime'];
    }

    async _fetch(endpoint, params = {}) {
        // Build query string manually — new URL() can fail on older Tizen engines
        var qs = '';
        var keys = Object.keys(params);
        for (var i = 0; i < keys.length; i++) {
            qs += (i === 0 ? '?' : '&') + encodeURIComponent(keys[i]) + '=' + encodeURIComponent(params[keys[i]]);
        }
        var fullUrl = this.mainUrl + endpoint + qs;
        try {
            var response = await Utils.fetchWithTimeout(fullUrl, {}, 15000);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return await response.json();
        } catch (e) {
            console.error('[Jikan] Fetch error for ' + endpoint + ':', e.message || e);
            return null;
        }
    }

    _mapAnime(item) {
        return {
            id: `anime_${item.mal_id}`,
            malId: item.mal_id,
            title: item.title || item.title_english,
            posterUrl: (item.images && item.images.jpg ? item.images.jpg.large_image_url : null) || (item.images && item.images.jpg ? item.images.jpg.image_url : null) || null,
            backdropUrl: (item.images && item.images.jpg ? item.images.jpg.large_image_url : null) || null,
            year: item.year || ((item.aired ? item.aired.from : null) ? new Date(item.aired.from).getFullYear().toString() : ''),
            rating: item.score ? item.score.toFixed(1) : null,
            description: item.synopsis || '',
            type: 'Anime',
            episodes: item.episodes || null,
            status: item.status || '',
            providerId: this.id,
            quality: 'HD'
        };
    }

    async search(query) {
        const data = await this._fetch('/anime', { q: query, limit: '20', sfw: 'true' });
        if (!data || !data.data) return [];
        return data.data.map(r => this._mapAnime(r));
    }

    async getMainPage() {
        const sections = [];

        // Top anime
        const top = await this._fetch('/top/anime', { limit: '20', filter: 'bypopularity' });
        if (top && top.data) {
            sections.push({
                name: '🌟 Anime Populares',
                items: top.data.map(r => this._mapAnime(r))
            });
        }

        // Wait a bit due to rate limiting
        await Utils.sleep(400);

        // Airing
        const airing = await this._fetch('/top/anime', { limit: '20', filter: 'airing' });
        if (airing && airing.data) {
            sections.push({
                name: '📡 Em Transmissão',
                items: airing.data.map(r => this._mapAnime(r))
            });
        }

        await Utils.sleep(400);

        // Top rated
        const topRated = await this._fetch('/top/anime', { limit: '20' });
        if (topRated && topRated.data) {
            sections.push({
                name: '🏅 Mais Bem Avaliados',
                items: topRated.data.map(r => this._mapAnime(r))
            });
        }

        return sections;
    }

    async load(item) {
        const data = await this._fetch(`/anime/${item.malId}/full`);
        if (!data || !data.data) return item;

        const detail = data.data;
        return Object.assign({}, item, {
            title: detail.title_english || detail.title,
            description: detail.synopsis || '',
            year: detail.year || (detail.aired && detail.aired.from ? new Date(detail.aired.from).getFullYear().toString() : ''),
            rating: detail.score ? detail.score.toFixed(1) : null,
            duration: detail.duration || '',
            genres: (detail.genres || []).map(g => g.name),
            studios: (detail.studios || []).map(s => s.name),
            episodes: detail.episodes,
            status: detail.status,
        });
    }

    async loadLinks(item) {
        return [
            {
                name: 'HLS Teste (AVPlay)',
                url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
                quality: 'HD'
            },
            {
                name: 'MP4 Teste (HTML5)',
                url: 'http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
                quality: '1080p'
            }
        ];
    }
}
