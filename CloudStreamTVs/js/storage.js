/**
 * CloudStream TV — Local Storage Manager
 * Handles all persistent data: favorites, watch history, settings, provider configs
 */

const Storage = {
    PREFIX: 'cloudstream_tv_',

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

    // ===== Watch History =====
    getWatchHistory() {
        return this.get('watch_history', []);
    },

    addToHistory(item, position = 0, duration = 0) {
        let history = this.getWatchHistory();
        history = history.filter(h => h.id !== item.id);
        history.unshift(Object.assign({}, item, { watchPosition: position, watchDuration: duration, timestamp: Date.now() }));
        // Keep max 50 items
        if (history.length > 50) history = history.slice(0, 50);
        this.set('watch_history', history);
    },

    getWatchPosition(itemId) {
        const item = this.getWatchHistory().find(h => h.id === itemId);
        return item ? { position: item.watchPosition, duration: item.watchDuration } : null;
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
        if (history.length > 10) history = history.slice(0, 10);
        this.set('search_history', history);
    }
};
