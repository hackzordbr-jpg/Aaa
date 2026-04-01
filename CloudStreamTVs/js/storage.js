/**
 * CloudStream TV — Local Storage Manager
 * Handles all persistent data: favorites, watch history, settings, provider configs
 * 
 * IMPROVEMENTS:
 * - Continue Watching with progress tracking
 * - Enhanced watch history with resume points
 * - Better data cleanup and limits
 */

const StorageManager = {
    PREFIX: 'cloudstream_tv_',
    MAX_HISTORY: 50,
    MAX_CONTINUE_WATCHING: 12,
    MAX_SEARCH_HISTORY: 10,

    /**
     * Initialize storage manager
     */
    init() {
        console.log('[StorageManager] Initialized');
        this._cleanupOldData();
    },

    /**
     * Get item from localStorage
     */
    get(key, defaultValue = null) {
        try {
            const value = localStorage.getItem(this.PREFIX + key);
            return value ? JSON.parse(value) : defaultValue;
        } catch (e) {
            console.warn('Storage.get error:', e);
            return defaultValue;
        }
    },

    /**
     * Set item in localStorage
     */
    set(key, value) {
        try {
            localStorage.setItem(this.PREFIX + key, JSON.stringify(value));
            return true;
        } catch (e) {
            console.warn('Storage.set error:', e);
            return false;
        }
    },

    /**
     * Remove item from localStorage
     */
    remove(key) {
        localStorage.removeItem(this.PREFIX + key);
    },

    /**
     * Cleanup old/invalid data
     */
    _cleanupOldData() {
        // Remove entries older than 30 days from history
        const history = this.getWatchHistory();
        const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
        const cleaned = history.filter(h => h.timestamp > thirtyDaysAgo);
        if (cleaned.length !== history.length) {
            this.set('watch_history', cleaned);
        }
    },

    // ===== Favorites =====
    getFavorites() {
        return this.get('favorites', []);
    },

    addFavorite(item) {
        const favorites = this.getFavorites();
        if (!favorites.find(f => f.id === item.id)) {
            favorites.unshift(item);
            this.set('favorites', favorites);
            return true;
        }
        return false;
    },

    removeFavorite(itemId) {
        const favorites = this.getFavorites().filter(f => f.id !== itemId);
        this.set('favorites', favorites);
    },

    isFavorite(itemId) {
        return this.getFavorites().some(f => f.id === itemId);
    },

    toggleFavorite(item) {
        if (this.isFavorite(item.id)) {
            this.removeFavorite(item.id);
            return false;
        } else {
            this.addFavorite(item);
            return true;
        }
    },

    // ===== Continue Watching (Progress Tracking) =====
    getContinueWatching() {
        const history = this.getWatchHistory();
        // Return items with progress > 0% and < 90%
        return history.filter(h => {
            const progress = h.watchPosition / h.watchDuration;
            return progress > 0.05 && progress < 0.9;
        }).slice(0, this.MAX_CONTINUE_WATCHING);
    },

    updateProgress(itemId, position, duration) {
        const history = this.getWatchHistory();
        const index = history.findIndex(h => h.id === itemId);
        if (index !== -1) {
            history[index].watchPosition = position;
            history[index].watchDuration = duration;
            history[index].timestamp = Date.now();
            // Move to front
            const [item] = history.splice(index, 1);
            history.unshift(item);
            this.set('watch_history', history);
        }
    },

    // ===== Watch History =====
    getWatchHistory() {
        return this.get('watch_history', []);
    },

    addToHistory(item, position = 0, duration = 0) {
        let history = this.getWatchHistory();
        history = history.filter(h => h.id !== item.id);
        
        const historyItem = Object.assign({}, item, {
            watchPosition: position,
            watchDuration: duration,
            timestamp: Date.now(),
            progress: duration > 0 ? Math.round((position / duration) * 100) : 0
        });
        
        history.unshift(historyItem);
        
        // Keep max items
        if (history.length > this.MAX_HISTORY) {
            history = history.slice(0, this.MAX_HISTORY);
        }
        
        this.set('watch_history', history);
    },

    getWatchPosition(itemId) {
        const item = this.getWatchHistory().find(h => h.id === itemId);
        return item ? { position: item.watchPosition, duration: item.watchDuration, progress: item.progress } : null;
    },

    clearHistory() {
        this.set('watch_history', []);
    },

    removeFromHistory(itemId) {
        const history = this.getWatchHistory().filter(h => h.id !== itemId);
        this.set('watch_history', history);
    },

    // ===== Provider Settings =====
    getProviderSettings() {
        return this.get('provider_settings', {});
    },

    setProviderEnabled(providerId, enabled) {
        const settings = this.getProviderSettings();
        settings[providerId] = { enabled };
        this.set('provider_settings', settings);
    },

    isProviderEnabled(providerId) {
        const settings = this.getProviderSettings();
        return settings[providerId] ? settings[providerId].enabled !== false : true;
    },

    // ===== App Settings =====
    getSettings() {
        return this.get('app_settings', {
            defaultQuality: 'auto',
            subtitleLanguage: 'pt',
            autoplayNext: true,
            adultContent: false,
            reduceMotion: false,
            showSeasonNumbers: true
        });
    },

    updateSettings(updates) {
        const settings = this.getSettings();
        Object.assign(settings, updates);
        this.set('app_settings', settings);
    },

    // ===== Search History =====
    getSearchHistory() {
        return this.get('search_history', []);
    },

    addSearchQuery(query) {
        let history = this.getSearchHistory();
        history = history.filter(q => q !== query);
        history.unshift(query);
        if (history.length > this.MAX_SEARCH_HISTORY) {
            history = history.slice(0, this.MAX_SEARCH_HISTORY);
        }
        this.set('search_history', history);
    },

    clearSearchHistory() {
        this.set('search_history', []);
    }
};

// Legacy alias for backward compatibility
const Storage = StorageManager;
