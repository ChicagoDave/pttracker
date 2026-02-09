// API functions for communicating with the backend

const API_BASE = '/api';

class PokerAPI {
    async request(endpoint, options = {}) {
        const url = `${API_BASE}${endpoint}`;
        const config = {
            headers: {
                'Content-Type': 'application/json',
                ...options.headers,
            },
            ...options,
        };

        try {
            const response = await fetch(url, config);
            
            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error || `HTTP ${response.status}`);
            }
            
            // Handle 204 No Content
            if (response.status === 204) {
                return null;
            }
            
            return await response.json();
        } catch (error) {
            console.error(`API Error (${endpoint}):`, error);
            throw error;
        }
    }

    // Get all sessions
    async getSessions(category = 'all', year = undefined) {
        let url = `/sessions?category=${category}`;
        if (year) url += `&year=${year}`;
        return this.request(url);
    }

    // Create completed session
    async createCompletedSession(sessionData) {
        return this.request('/sessions/completed', {
            method: 'POST',
            body: JSON.stringify(sessionData),
        });
    }

    // Update session
    async updateSession(id, updates) {
        return this.request(`/sessions/${id}`, {
            method: 'PUT',
            body: JSON.stringify(updates),
        });
    }

    // Delete session
    async deleteSession(id) {
        return this.request(`/sessions/${id}`, {
            method: 'DELETE',
        });
    }

    // Get statistics
    async getStats(category = 'all', year = undefined) {
        let url = `/sessions/stats?category=${category}`;
        if (year) url += `&year=${year}`;
        return this.request(url);
    }

    // Get dropdown configuration
    async getConfig() {
        return this.request('/sessions/config');
    }

    // Get year progress data
    async getYearProgress(year, filter = 'all') {
        return this.request(`/sessions/year-progress/${year}?filter=${filter}`);
    }

    // Get available years
    async getAvailableYears() {
        return this.request('/sessions/available-years');
    }

    // Get progress data for time period view
    async getProgressData(period = '1m', category = 'all', year = undefined) {
        let url = `/sessions/progress/weekly?period=${period}&category=${category}`;
        if (year) url += `&year=${year}`;
        return this.request(url);
    }

    // Get totals (all, cash, tournament, online)
    async getTotals(year = undefined) {
        let url = '/sessions/totals';
        if (year) url += `?year=${year}`;
        return this.request(url);
    }

    // Create online transaction (deposit/withdrawal)
    async createOnlineTransaction(data) {
        return this.request('/sessions/online', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    }

    // Get monthly totals
    async getMonthlyTotals(year = undefined) {
        let url = '/sessions/monthly-totals';
        if (year) url += `?year=${year}`;
        return this.request(url);
    }

    // Get yearly summary
    async getYearlySummary() {
        return this.request('/sessions/yearly-summary');
    }
}

// Create global API instance
window.pokerAPI = new PokerAPI();

// Utility functions
function formatCurrency(amount) {
    if (amount === null || amount === undefined) return '$0';
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(amount);
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });
}

function formatDuration(minutes) {
    if (!minutes) return 'N/A';
    
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    
    if (hours === 0) {
        return `${mins}m`;
    } else if (mins === 0) {
        return `${hours}h`;
    } else {
        return `${hours}h ${mins}m`;
    }
}

function showToast(message, bgClass) {
    const isMobile = window.innerWidth < 576;
    const posClass = isMobile
        ? 'position-fixed bottom-0 start-50 translate-middle-x mb-3'
        : 'position-fixed top-0 end-0 m-3';
    const toast = document.createElement('div');
    toast.className = `toast align-items-center text-white ${bgClass} border-0 ${posClass}`;
    toast.style.zIndex = '9999';
    toast.innerHTML = `
        <div class="d-flex">
            <div class="toast-body">${message}</div>
            <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
        </div>
    `;

    document.body.appendChild(toast);
    const bsToast = new bootstrap.Toast(toast);
    bsToast.show();

    toast.addEventListener('hidden.bs.toast', () => {
        document.body.removeChild(toast);
    });
}

function showError(message) {
    showToast(message, 'bg-danger');
}

function showSuccess(message) {
    showToast(message, 'bg-success');
}

function showLoading(show = true) {
    const spinner = document.getElementById('loadingSpinner');
    if (spinner) {
        spinner.style.display = show ? 'block' : 'none';
    }
}