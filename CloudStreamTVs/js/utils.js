/**
 * CloudStream TV — Utility Functions
 * Helpers, formatters, DOM utilities
 */

const Utils = {
    /**
     * Safe querySelector
     */
    $(selector, parent = document) {
        return parent.querySelector(selector);
    },

    $$(selector, parent = document) {
        return Array.from(parent.querySelectorAll(selector));
    },

    /**
     * Create element with attributes and children
     */
    createElement(tag, attrs = {}, children = []) {
        const el = document.createElement(tag);
        const keys = Object.keys(attrs);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const val = attrs[key];
            if (key === 'className') {
                el.className = val;
            } else if (key === 'innerHTML') {
                el.innerHTML = val;
            } else if (key === 'textContent') {
                el.textContent = val;
            } else if (key.startsWith('on')) {
                el.addEventListener(key.slice(2).toLowerCase(), val);
            } else if (key === 'style' && typeof val === 'object') {
                Object.assign(el.style, val);
            } else if (key === 'dataset') {
                const dataKeys = Object.keys(val);
                for (let j = 0; j < dataKeys.length; j++) {
                    const dk = dataKeys[j];
                    el.dataset[dk] = val[dk];
                }
            } else {
                el.setAttribute(key, val);
            }
        }
        children.forEach(child => {
            if (typeof child === 'string') {
                el.appendChild(document.createTextNode(child));
            } else if (child) {
                el.appendChild(child);
            }
        });
        return el;
    },

    /**
     * Format time from seconds
     */
    formatTime(seconds) {
        if (isNaN(seconds) || !isFinite(seconds)) return '0:00';
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        if (h > 0) {
            return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        }
        return `${m}:${s.toString().padStart(2, '0')}`;
    },

    /**
     * Debounce function
     */
    debounce(fn, delay = 300) {
        let timer;
        return function() {
            const args = arguments;
            clearTimeout(timer);
            timer = setTimeout(() => fn.apply(null, args), delay);
        };
    },

    /**
     * Throttle function
     */
    throttle(fn, limit = 200) {
        let inThrottle = false;
        return function() {
            const args = arguments;
            if (!inThrottle) {
                fn.apply(null, args);
                inThrottle = true;
                setTimeout(() => inThrottle = false, limit);
            }
        };
    },

    /**
     * Generate unique ID
     */
    generateId() {
        return 'id_' + Math.random().toString(36).substr(2, 9);
    },

    /**
     * Truncate text
     */
    truncate(text, maxLen = 150) {
        if (!text) return '';
        if (text.length <= maxLen) return text;
        return text.substr(0, maxLen).trim() + '...';
    },

    /**
     * Show toast notification
     */
    showToast(message, type = 'info', duration = 3000) {
        const container = document.getElementById('toast-container');
        const toast = this.createElement('div', {
            className: `toast ${type}`,
            textContent: message
        });
        container.appendChild(toast);
        setTimeout(() => {
            toast.classList.add('fade-out');
            setTimeout(() => toast.remove(), 300);
        }, duration);
    },

    /**
     * Generate placeholder poster color based on title
     */
    stringToColor(str) {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            hash = str.charCodeAt(i) + ((hash << 5) - hash);
        }
        const hue = Math.abs(hash) % 360;
        return `hsl(${hue}, 45%, 25%)`;
    },

    /**
     * Create poster placeholder SVG
     */
    createPosterPlaceholder(title) {
        const color = this.stringToColor(title || 'X');
        const initial = (title || '?')[0].toUpperCase();
        return `data:image/svg+xml,${encodeURIComponent(`
            <svg xmlns="http://www.w3.org/2000/svg" width="185" height="265" viewBox="0 0 185 265">
                <rect width="185" height="265" fill="${color}"/>
                <text x="92.5" y="140" font-family="Inter,sans-serif" font-size="48" font-weight="700" fill="rgba(255,255,255,0.3)" text-anchor="middle" alignment-baseline="middle">${initial}</text>
            </svg>
        `)}`;
    },

    /**
     * Fetch with timeout
     */
    async fetchWithTimeout(url, options = {}, timeout = 15000) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                reject(new Error('Timeout na requisição'));
            }, timeout);

            fetch(url, options)
                .then(response => {
                    clearTimeout(timer);
                    resolve(response);
                })
                .catch(error => {
                    clearTimeout(timer);
                    reject(error);
                });
        });
    },

    /**
     * Parse URL params
     */
    parseParams(url) {
        const params = {};
        const urlObj = new URL(url);
        urlObj.searchParams.forEach((value, key) => {
            params[key] = value;
        });
        return params;
    },

    /**
     * Sleep/delay
     */
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    },

    /**
     * Retry an async function
     */
    async retry(fn, retries = 3, delay = 1000) {
        for (let i = 0; i < retries; i++) {
            try {
                return await fn();
            } catch (error) {
                if (i === retries - 1) throw error;
                await this.sleep(delay);
            }
        }
    }
};
