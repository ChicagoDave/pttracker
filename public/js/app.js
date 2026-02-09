// Main application logic

// Version information
const APP_VERSION = '2.0.0';
const BUILD_DATE = new Date().toISOString().split('T')[0];

class PokerTracker {
    constructor() {
        this.sessions = [];
        this.stats = {};
        this.config = {};
        this.calculatedDuration = undefined;
        this.yearProgressChart = null;
        this.currentFilter = 'all';
        this.chartFilter = 'all';
        this.chartPeriod = 'all';
        this.totals = { all: 0, cash: 0, tournament: 0, online: 0 };
        this.selectedYear = undefined; // undefined = all time
        this.availableYears = [];
        this.init();
    }

    async init() {
        // Set version info
        document.getElementById('appVersion').textContent = APP_VERSION;
        document.getElementById('buildDate').textContent = BUILD_DATE;
        
        // Check authentication first
        const isAuthenticated = await this.checkAuthentication();
        if (!isAuthenticated) {
            window.location.href = '/login';
            return;
        }
        
        this.setupEventListeners();
        await this.loadConfig();
        await this.loadAvailableYears();
        await this.loadData();
        await this.loadTotals();
        await this.initProgressChart();
    }

    async checkAuthentication() {
        try {
            const response = await fetch('/api/auth/me');
            const data = await response.json();
            return data.authenticated;
        } catch (error) {
            console.error('Auth check failed:', error);
            return false;
        }
    }

    setupEventListeners() {
        // Add completed session button
        document.getElementById('addCompletedBtn').addEventListener('click', () => {
            this.openCompletedSessionModal();
        });

        // Online transaction button
        document.getElementById('onlineTransactionBtn').addEventListener('click', () => {
            this.openOnlineTransactionModal();
        });

        // Save online transaction button
        document.getElementById('saveOnlineTransactionBtn').addEventListener('click', () => {
            this.saveOnlineTransaction();
        });

        // Save completed session button
        document.getElementById('saveCompletedBtn').addEventListener('click', () => {
            this.saveCompletedSession();
        });

        // Save edit session button
        document.getElementById('saveEditBtn').addEventListener('click', () => {
            this.saveEditSession();
        });

        // Refresh button for table tab
        document.getElementById('refreshTableBtn').addEventListener('click', () => {
            this.loadData();
        });

        // Logout button
        document.getElementById('logoutBtn').addEventListener('click', () => {
            this.logout();
        });

        // Completed session form validation and calculations
        document.getElementById('completedBuyIn').addEventListener('input', this.updateCompletedSessionCalc);
        document.getElementById('completedCashOut').addEventListener('input', this.updateCompletedSessionCalc);
        document.getElementById('startDateTime').addEventListener('change', this.updateCompletedSessionCalc);
        document.getElementById('endDateTime').addEventListener('change', this.updateCompletedSessionCalc);

        // Edit session form validation and calculations
        document.getElementById('editBuyIn').addEventListener('input', this.updateEditSessionCalc.bind(this));
        document.getElementById('editCashOut').addEventListener('input', this.updateEditSessionCalc.bind(this));
        document.getElementById('editStartDateTime').addEventListener('change', this.updateEditSessionCalc.bind(this));
        document.getElementById('editEndDateTime').addEventListener('change', this.updateEditSessionCalc.bind(this));

        // Chart period selector
        document.querySelectorAll('input[name="chartPeriod"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.chartPeriod = e.target.value;
                this.updateProgressChart();
            });
        });

        // Tab change event
        document.querySelectorAll('#mainTabs button[data-bs-toggle="tab"]').forEach(tab => {
            tab.addEventListener('shown.bs.tab', async () => {
                if (tab.id === 'history-tab') {
                    await this.loadData();
                    this.updateSessionsTable();
                } else if (tab.id === 'monthly-tab') {
                    await this.loadMonthlyTotals();
                }
            });
        });

        // Filter buttons
        document.querySelectorAll('input[name="transactionFilter"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.currentFilter = e.target.value;
                this.updateSessionsTable();
            });
        });

        // Chart filter buttons
        document.querySelectorAll('input[name="chartFilter"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.chartFilter = e.target.value;
                this.updateProgressChart();
            });
        });
    }

    openCompletedSessionModal() {
        // Reset form
        document.getElementById('completedSessionForm').reset();
        
        // Set default start time to yesterday
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        yesterday.setHours(19, 0, 0, 0); // 7 PM
        document.getElementById('startDateTime').value = this.formatDateTimeLocal(yesterday);
        
        // Set default end time to yesterday + 4 hours
        const endTime = new Date(yesterday);
        endTime.setHours(23, 0, 0, 0); // 11 PM
        document.getElementById('endDateTime').value = this.formatDateTimeLocal(endTime);
        
        // Set default cash out to $0
        document.getElementById('completedCashOut').value = '0';
        
        // Set dropdown defaults
        setTimeout(() => {
            document.getElementById('completedLocation').value = 'Rivers';
            document.getElementById('completedGame').value = 'NLHE';
            document.getElementById('completedBlinds').value = '$1/$3';
            this.updateCompletedSessionCalc();
        }, 50);
        
        // Hide profit display initially
        document.getElementById('profitDisplay').style.display = 'none';
        
        const modal = new bootstrap.Modal(document.getElementById('completedSessionModal'));
        modal.show();
    }
    
    formatDateTimeLocal(date) {
        const year = date.getFullYear();
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        const day = date.getDate().toString().padStart(2, '0');
        const hours = date.getHours().toString().padStart(2, '0');
        const minutes = date.getMinutes().toString().padStart(2, '0');
        return `${year}-${month}-${day}T${hours}:${minutes}`;
    }

    async loadConfig() {
        try {
            this.config = await window.pokerAPI.getConfig();
            this.populateDropdowns();
        } catch (error) {
            console.error('Failed to load config:', error);
            // Use default values if config fails to load
            this.config = {
                casinos: ['Rivers', 'GVC', 'Wind Creek', 'Home Game', 'Other'],
                games: ['NLHE', 'PLO', 'PLO5', 'Mixed', 'Other'],
                blinds: ['$1/$3', '$2/$5', '$5/$10', '$10/$25', '$25/$50', 'Other']
            };
            this.populateDropdowns();
        }
    }

    populateDropdowns() {
        // Populate location dropdowns
        this.populateSelect('completedLocation', this.config.casinos);
        this.populateSelect('editLocation', this.config.casinos);

        // Populate game dropdowns
        this.populateSelect('completedGame', this.config.games);
        this.populateSelect('editGame', this.config.games);

        // Populate blinds dropdowns
        this.populateSelect('completedBlinds', this.config.blinds);
        this.populateSelect('editBlinds', this.config.blinds);
    }

    populateSelect(elementId, options) {
        const select = document.getElementById(elementId);
        if (!select) return;
        
        // Keep the first default option
        const firstOption = select.querySelector('option');
        select.innerHTML = '';
        if (firstOption) {
            select.appendChild(firstOption);
        }
        
        // Add all options
        options.forEach(option => {
            const optionElement = document.createElement('option');
            optionElement.value = option;
            optionElement.textContent = option;
            select.appendChild(optionElement);
        });
        
        // Set defaults based on element ID
        this.setDefaultValues(elementId);
    }

    setDefaultValues(elementId) {
        const select = document.getElementById(elementId);
        if (!select) return;
        
        // Set defaults
        if (elementId.includes('location') || elementId === 'location') {
            select.value = 'Rivers';
        } else if (elementId.includes('game') || elementId === 'game') {
            select.value = 'NLHE';
        } else if (elementId.includes('blinds') || elementId === 'blinds') {
            select.value = '$1/$3';
        }
    }

    async saveCompletedSession() {
        const gameType = document.getElementById('completedGameType').value;
        const buyIn = parseFloat(document.getElementById('completedBuyIn').value);
        const cashOut = parseFloat(document.getElementById('completedCashOut').value);
        const startDate = document.getElementById('startDateTime').value;
        const endDate = document.getElementById('endDateTime').value;
        const location = document.getElementById('completedLocation').value;
        const game = document.getElementById('completedGame').value;
        const blinds = document.getElementById('completedBlinds').value;
        const notes = document.getElementById('completedNotes').value.trim();

        if (!gameType || !buyIn || cashOut === undefined || cashOut === null || !startDate || !endDate) {
            showError('Please fill in all required fields');
            return;
        }

        if (buyIn <= 0) {
            showError('Buy-in must be greater than 0');
            return;
        }

        if (cashOut < 0) {
            showError('Cash out cannot be negative');
            return;
        }

        const start = new Date(startDate);
        const end = new Date(endDate);

        if (end <= start) {
            showError('End time must be after start time');
            return;
        }

        // Use the pre-calculated duration
        const duration = this.calculatedDuration || Math.round((end.getTime() - start.getTime()) / (1000 * 60));

        try {
            showLoading(true);
            
            const sessionData = {
                gameType,
                buyIn,
                cashOut,
                startDate: start.toISOString(),
                endDate: end.toISOString(),
                location: location || undefined,
                game: game || undefined,
                blinds: blinds || undefined,
                notes: notes || undefined
            };

            await window.pokerAPI.createCompletedSession(sessionData);
            
            // Close modal
            const modal = bootstrap.Modal.getInstance(document.getElementById('completedSessionModal'));
            modal.hide();
            
            showSuccess('Completed session added successfully!');
            await this.loadData();
        } catch (error) {
            showError('Failed to save completed session: ' + error.message);
        } finally {
            showLoading(false);
        }
    }

    updateCompletedSessionCalc() {
        const buyIn = parseFloat(document.getElementById('completedBuyIn').value) || 0;
        const cashOut = parseFloat(document.getElementById('completedCashOut').value);
        const startDate = document.getElementById('startDateTime').value;
        const endDate = document.getElementById('endDateTime').value;
        
        const profitDisplay = document.getElementById('profitDisplay');
        const profitAmount = document.getElementById('profitAmount');
        const sessionDuration = document.getElementById('sessionDuration');
        
        if (buyIn > 0 && !isNaN(cashOut) && cashOut >= 0 && startDate && endDate) {
            const start = new Date(startDate);
            const end = new Date(endDate);
            
            if (end > start) {
                const profit = cashOut - buyIn;
                const duration = Math.round((end.getTime() - start.getTime()) / (1000 * 60));
                
                profitAmount.textContent = formatCurrency(profit);
                profitAmount.className = profit >= 0 ? 'text-success' : 'text-danger';
                sessionDuration.textContent = formatDuration(duration);
                
                profitDisplay.style.display = 'block';
                profitDisplay.className = profit >= 0 ? 'alert alert-success' : 'alert alert-warning';
                
                // Update the actual form data with calculated duration
                this.calculatedDuration = duration;
            } else {
                profitDisplay.style.display = 'none';
                this.calculatedDuration = undefined;
            }
        } else {
            profitDisplay.style.display = 'none';
            this.calculatedDuration = undefined;
        }
    }

    openEditSessionModal(sessionId) {
        const session = this.sessions.find(s => s.id === sessionId);
        if (!session) return;

        // Set session ID
        document.getElementById('editSessionId').value = sessionId;
        
        // Populate form with session data
        document.getElementById('editGameType').value = session.gameType;
        document.getElementById('editBuyIn').value = session.buyIn;
        document.getElementById('editCashOut').value = session.cashOut || 0;
        document.getElementById('editNotes').value = session.notes || '';
        
        // Set dropdowns
        setTimeout(() => {
            document.getElementById('editLocation').value = session.location || '';
            document.getElementById('editGame').value = session.game || '';
            document.getElementById('editBlinds').value = session.blinds || '';
        }, 50);
        
        // Set dates if available
        if (session.date) {
            document.getElementById('editStartDateTime').value = this.formatDateTimeLocal(new Date(session.date));
        }
        if (session.endDate) {
            document.getElementById('editEndDateTime').value = this.formatDateTimeLocal(new Date(session.endDate));
        } else {
            // For sessions without endDate, estimate based on duration
            const startDate = new Date(session.date);
            const endDate = new Date(startDate.getTime() + (session.duration || 240) * 60000);
            document.getElementById('editEndDateTime').value = this.formatDateTimeLocal(endDate);
        }
        
        // Update calculations
        setTimeout(() => {
            this.updateEditSessionCalc();
        }, 100);
        
        const modal = new bootstrap.Modal(document.getElementById('editSessionModal'));
        modal.show();
    }

    async saveEditSession() {
        const sessionId = parseInt(document.getElementById('editSessionId').value);
        const gameType = document.getElementById('editGameType').value;
        const buyIn = parseFloat(document.getElementById('editBuyIn').value);
        const cashOut = parseFloat(document.getElementById('editCashOut').value);
        const location = document.getElementById('editLocation').value;
        const game = document.getElementById('editGame').value;
        const blinds = document.getElementById('editBlinds').value;
        const notes = document.getElementById('editNotes').value.trim();
        const startDate = document.getElementById('editStartDateTime').value;
        const endDate = document.getElementById('editEndDateTime').value;

        if (!gameType || !buyIn) {
            showError('Please fill in all required fields');
            return;
        }

        if (buyIn <= 0) {
            showError('Buy-in must be greater than 0');
            return;
        }

        if (!isNaN(cashOut) && cashOut < 0) {
            showError('Cash out cannot be negative');
            return;
        }

        try {
            showLoading(true);
            
            const updates = {
                gameType,
                buyIn,
                location: location || undefined,
                game: game || undefined,
                blinds: blinds || undefined,
                notes: notes || undefined
            };

            // Add cash out and date info if session is completed
            if (!isNaN(cashOut)) {
                updates.cashOut = cashOut;
                updates.profit = cashOut - buyIn;
                updates.isActive = false;
            }

            if (startDate) {
                updates.date = new Date(startDate).toISOString();
            }

            if (endDate && startDate) {
                const start = new Date(startDate);
                const end = new Date(endDate);
                if (end > start) {
                    updates.endDate = end.toISOString();
                    updates.duration = Math.round((end.getTime() - start.getTime()) / (1000 * 60));
                }
            }

            await window.pokerAPI.updateSession(sessionId, updates);
            
            // Close modal
            const modal = bootstrap.Modal.getInstance(document.getElementById('editSessionModal'));
            modal.hide();
            
            showSuccess('Session updated successfully!');
            await this.loadData();
        } catch (error) {
            showError('Failed to update session: ' + error.message);
        } finally {
            showLoading(false);
        }
    }

    updateEditSessionCalc() {
        const buyIn = parseFloat(document.getElementById('editBuyIn').value) || 0;
        const cashOut = parseFloat(document.getElementById('editCashOut').value);
        const startDate = document.getElementById('editStartDateTime').value;
        const endDate = document.getElementById('editEndDateTime').value;
        
        const profitDisplay = document.getElementById('editProfitDisplay');
        const profitAmount = document.getElementById('editProfitAmount');
        const sessionDuration = document.getElementById('editSessionDuration');
        
        if (buyIn > 0 && !isNaN(cashOut) && cashOut >= 0 && startDate && endDate) {
            const start = new Date(startDate);
            const end = new Date(endDate);
            
            if (end > start) {
                const profit = cashOut - buyIn;
                const duration = Math.round((end.getTime() - start.getTime()) / (1000 * 60));
                
                profitAmount.textContent = formatCurrency(profit);
                profitAmount.className = profit >= 0 ? 'text-success' : 'text-danger';
                sessionDuration.textContent = formatDuration(duration);
                
                profitDisplay.style.display = 'block';
                profitDisplay.className = profit >= 0 ? 'alert alert-success' : 'alert alert-warning';
            } else {
                profitDisplay.style.display = 'none';
            }
        } else {
            profitDisplay.style.display = 'none';
        }
    }

    async deleteSession(sessionId) {
        if (!confirm('Are you sure you want to delete this session?')) {
            return;
        }

        try {
            showLoading(true);
            await window.pokerAPI.deleteSession(sessionId);
            showSuccess('Session deleted successfully!');
            await this.loadData();
        } catch (error) {
            showError('Failed to delete session: ' + error.message);
        } finally {
            showLoading(false);
        }
    }

    async loadData() {
        try {
            showLoading(true);

            const [sessions, stats] = await Promise.all([
                window.pokerAPI.getSessions('all', this.selectedYear),
                window.pokerAPI.getStats('all', this.selectedYear)
            ]);

            this.sessions = sessions;
            this.stats = stats;
            
            this.updateUI();
            
            // Update progress chart
            await this.updateProgressChart();
            
            // Reload totals
            await this.loadTotals();
        } catch (error) {
            showError('Failed to load data: ' + error.message);
        } finally {
            showLoading(false);
        }
    }

    updateUI() {
        this.updateStats();

        // Check if history tab is active
        const historyTab = document.querySelector('#history-tab');
        if (historyTab && historyTab.classList.contains('active')) {
            this.updateSessionsTable();
        }
    }

    updateStats() {
        const { totalSessions, winRate, hourlyRate } = this.stats;

        // Update stat cards
        document.getElementById('totalSessions').textContent = totalSessions;
        document.getElementById('winRate').textContent = `${Math.round(winRate)}%`;
        document.getElementById('hourlyRate').textContent = formatCurrency(hourlyRate);
    }

    async loadTotals() {
        try {
            const totals = await window.pokerAPI.getTotals(this.selectedYear);
            this.totals = totals;

            const updateTotal = (id, value) => {
                const el = document.getElementById(id);
                el.textContent = formatCurrency(value);
                el.className = value >= 0 ? 'mb-0 text-success' : 'mb-0 text-danger';
            };

            updateTotal('totalProfitAll', totals.all);
            updateTotal('totalProfitCash', totals.cash);
            updateTotal('totalProfitTournament', totals.tournament);
            updateTotal('totalProfitOnline', totals.online);
        } catch (error) {
            console.error('Failed to load totals:', error);
        }
    }

    updateSessionsTable() {
        const tbody = document.getElementById('sessionsTableBody');
        const cardList = document.getElementById('sessionsCardList');

        // Filter sessions based on current filter
        let displaySessions = this.sessions.filter(s => !s.isActive);

        if (this.currentFilter !== 'all') {
            displaySessions = displaySessions.filter(s => s.gameType === this.currentFilter);
        }

        if (displaySessions.length === 0) {
            const emptyMsg = `
                <div class="text-center py-5">
                    <h5>No ${this.currentFilter === 'all' ? 'sessions' : this.currentFilter + ' sessions'} found</h5>
                    <p>Start tracking your poker sessions to see data here.</p>
                </div>
            `;
            tbody.innerHTML = `<tr><td colspan="9" class="text-center py-5"><h5>No ${this.currentFilter === 'all' ? 'sessions' : this.currentFilter + ' sessions'} found</h5><p>Start tracking your poker sessions to see data here.</p></td></tr>`;
            cardList.innerHTML = emptyMsg;

            // Update summary to show zeros
            document.getElementById('summaryTotalProfit').textContent = formatCurrency(0);
            document.getElementById('summaryTotalProfit').className = 'text-muted mb-0';
            document.getElementById('summaryTotalSessions').textContent = '0';
            document.getElementById('summaryAvgSession').textContent = formatCurrency(0);
            document.getElementById('summaryAvgSession').className = 'text-muted mb-0';
            document.getElementById('summaryTotalHours').textContent = '0h';
            return;
        }

        // Sort sessions by date (newest first) and calculate running totals
        const sortedSessions = displaySessions.sort((a, b) =>
            new Date(b.date) - new Date(a.date)
        );

        // Calculate running totals (from oldest to newest)
        let runningTotal = 0;
        const sessionsWithRunningTotal = sortedSessions.reverse().map(session => {
            runningTotal += session.profit || 0;
            return { ...session, runningTotal };
        }).reverse(); // Reverse back to newest first for display

        // Update summary stats based on filter (exclude online transactions from session counts)
        const totalProfit = sessionsWithRunningTotal.reduce((sum, s) => sum + (s.profit || 0), 0);
        const realSessions = sessionsWithRunningTotal.filter(s => s.gameType !== 'online');
        const totalSessions = realSessions.length;
        const sessionProfit = realSessions.reduce((sum, s) => sum + (s.profit || 0), 0);
        const avgSession = totalSessions > 0 ? sessionProfit / totalSessions : 0;
        const totalHours = realSessions.reduce((sum, s) => sum + ((s.duration || 0) / 60), 0);

        document.getElementById('summaryTotalProfit').textContent = formatCurrency(totalProfit);
        document.getElementById('summaryTotalProfit').className = totalProfit >= 0 ? 'text-success mb-0' : 'text-danger mb-0';
        document.getElementById('summaryTotalSessions').textContent = totalSessions;
        document.getElementById('summaryAvgSession').textContent = formatCurrency(avgSession);
        document.getElementById('summaryAvgSession').className = avgSession >= 0 ? 'text-success mb-0' : 'text-danger mb-0';
        document.getElementById('summaryTotalHours').textContent = `${Math.round(totalHours)}h`;

        // Desktop table rows
        tbody.innerHTML = sessionsWithRunningTotal.map(session => this.createSessionTableRow(session)).join('');

        // Mobile card list
        cardList.innerHTML = sessionsWithRunningTotal.map(session => this.createMobileSessionCard(session)).join('');
    }

    createSessionTableRow(session) {
        const profit = session.profit || 0;
        const profitClass = profit >= 0 ? 'text-success' : 'text-danger';
        const runningTotalClass = session.runningTotal >= 0 ? 'text-success fw-bold' : 'text-danger fw-bold';

        let typeBadge;
        if (session.gameType === 'online') {
            const subLabel = session.subType === 'withdrawal' ? 'Withdrawal' : 'Deposit';
            typeBadge = `<span class="badge bg-info">${subLabel}</span>`;
        } else {
            typeBadge = `<span class="badge ${session.gameType === 'cash' ? 'bg-success' : 'bg-primary'}">
                ${session.gameType === 'cash' ? 'Cash' : 'Tourn'}
            </span>`;
        }

        const isOnline = session.gameType === 'online';

        return `
            <tr>
                <td>${formatDate(session.date)}</td>
                <td>${session.location || '-'}</td>
                <td>
                    ${typeBadge}
                    ${!isOnline && session.game ? ` ${session.game}` : ''}
                    ${!isOnline && session.blinds ? ` • ${session.blinds}` : ''}
                </td>
                <td>${isOnline ? '-' : formatCurrency(session.buyIn)}</td>
                <td>${isOnline ? formatCurrency(session.cashOut || 0) : formatCurrency(session.cashOut || 0)}</td>
                <td class="${profitClass}">${formatCurrency(profit)}</td>
                <td class="${runningTotalClass}">${formatCurrency(session.runningTotal)}</td>
                <td>${session.duration ? formatDuration(session.duration) : '-'}</td>
                <td>
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="app.openEditSessionModal(${session.id})" title="Edit">
                        Edit
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="app.deleteSession(${session.id})" title="Delete">
                        Delete
                    </button>
                </td>
            </tr>
        `;
    }

    createMobileSessionCard(session) {
        const profit = session.profit || 0;
        const profitClass = profit >= 0 ? 'text-success' : 'text-danger';

        let typeBadge;
        if (session.gameType === 'online') {
            const subLabel = session.subType === 'withdrawal' ? 'Withdrawal' : 'Deposit';
            typeBadge = `<span class="badge bg-info">${subLabel}</span>`;
        } else {
            typeBadge = `<span class="badge ${session.gameType === 'cash' ? 'bg-success' : 'bg-primary'}">${session.gameType === 'cash' ? 'Cash' : 'Tourn'}</span>`;
        }

        const isOnline = session.gameType === 'online';

        return `
            <div class="card mb-2 mobile-session-card">
                <div class="card-body py-2 px-3">
                    <div class="d-flex justify-content-between align-items-start">
                        <div class="flex-grow-1 me-2">
                            <div class="d-flex align-items-center gap-2 mb-1">
                                ${typeBadge}
                                <small class="text-muted">${formatDate(session.date)}</small>
                            </div>
                            <div class="session-details">
                                ${session.location ? session.location : ''}${!isOnline && session.game ? ` • ${session.game}` : ''}${!isOnline && session.blinds ? ` • ${session.blinds}` : ''}
                            </div>
                            ${!isOnline ? `<div class="session-details">Buy-in: ${formatCurrency(session.buyIn)}${session.duration ? ` • ${formatDuration(session.duration)}` : ''}</div>` : ''}
                        </div>
                        <div class="text-end">
                            <div class="fw-bold ${profitClass}" style="font-size: 1.1rem;">${formatCurrency(profit)}</div>
                            <small class="text-muted">${formatCurrency(session.runningTotal)}</small>
                        </div>
                    </div>
                    <div class="d-flex justify-content-end gap-2 mt-1">
                        <button class="btn btn-sm btn-outline-primary" onclick="app.openEditSessionModal(${session.id})">Edit</button>
                        <button class="btn btn-sm btn-outline-danger" onclick="app.deleteSession(${session.id})">Delete</button>
                    </div>
                </div>
            </div>
        `;
    }

    // Online transaction methods
    openOnlineTransactionModal() {
        document.getElementById('onlineTransactionForm').reset();
        document.getElementById('onlineDate').value = new Date().toISOString().split('T')[0];

        const modal = new bootstrap.Modal(document.getElementById('onlineTransactionModal'));
        modal.show();
    }

    async saveOnlineTransaction() {
        const type = document.querySelector('input[name="onlineType"]:checked').value;
        const amount = parseFloat(document.getElementById('onlineAmount').value);
        const date = document.getElementById('onlineDate').value;
        const notes = document.getElementById('onlineNotes').value.trim();

        if (!amount || amount <= 0) {
            showError('Please enter a valid amount');
            return;
        }

        if (!date) {
            showError('Please select a date');
            return;
        }

        try {
            showLoading(true);

            await window.pokerAPI.createOnlineTransaction({
                type,
                amount,
                date,
                notes: notes || undefined
            });

            const modal = bootstrap.Modal.getInstance(document.getElementById('onlineTransactionModal'));
            modal.hide();

            showSuccess(`Online ${type} recorded successfully!`);
            await this.loadData();
        } catch (error) {
            showError('Failed to save online transaction: ' + error.message);
        } finally {
            showLoading(false);
        }
    }

    // Year selector methods
    async loadAvailableYears() {
        try {
            this.availableYears = await window.pokerAPI.getAvailableYears();
            this.renderYearSelector();
        } catch (error) {
            console.error('Failed to load available years:', error);
            this.availableYears = [new Date().getFullYear()];
            this.renderYearSelector();
        }
    }

    renderYearSelector() {
        const container = document.getElementById('yearSelectorGroup');
        if (!container) return;

        let html = `
            <input type="radio" class="btn-check" name="yearSelector" id="yearAll" value="" ${!this.selectedYear ? 'checked' : ''}>
            <label class="btn btn-outline-secondary" for="yearAll">All Time</label>
        `;

        this.availableYears.forEach(year => {
            const yearStr = year.toString();
            html += `
                <input type="radio" class="btn-check" name="yearSelector" id="year${year}" value="${yearStr}" ${this.selectedYear === yearStr ? 'checked' : ''}>
                <label class="btn btn-outline-secondary" for="year${year}">${year}</label>
            `;
        });

        container.innerHTML = html;

        // Bind listeners
        container.querySelectorAll('input[name="yearSelector"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.onYearChanged(e.target.value || undefined);
            });
        });
    }

    async onYearChanged(year) {
        this.selectedYear = year;
        await Promise.all([
            this.loadData(),
            this.loadTotals()
        ]);

        // If monthly tab is active, reload it too
        const monthlyTab = document.querySelector('#monthly-tab');
        if (monthlyTab && monthlyTab.classList.contains('active')) {
            await this.loadMonthlyTotals();
        }
    }

    // Monthly totals methods
    async loadMonthlyTotals() {
        try {
            showLoading(true);

            const [monthlyData, yearlySummary] = await Promise.all([
                window.pokerAPI.getMonthlyTotals(this.selectedYear),
                window.pokerAPI.getYearlySummary()
            ]);

            this.renderMonthlyTotals(monthlyData);

            // Show yearly summary only when viewing all time
            const yearlyContainer = document.getElementById('yearlySummaryContainer');
            if (!this.selectedYear) {
                yearlyContainer.style.display = 'block';
                this.renderYearlySummary(yearlySummary);
            } else {
                yearlyContainer.style.display = 'none';
            }
        } catch (error) {
            console.error('Failed to load monthly totals:', error);
            showError('Failed to load monthly totals');
        } finally {
            showLoading(false);
        }
    }

    renderMonthlyTotals(data) {
        const tbody = document.getElementById('monthlyTotalsBody');
        const cardContainer = document.getElementById('monthlyTotalsCards');

        if (!data || data.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="text-center py-4 text-muted">No data available</td></tr>`;
            cardContainer.innerHTML = `<div class="text-center py-4 text-muted">No data available</div>`;
            return;
        }

        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

        // Desktop table
        tbody.innerHTML = data.map(row => {
            const [year, month] = row.month.split('-');
            const monthLabel = `${monthNames[parseInt(month) - 1]} ${year}`;

            return `
                <tr>
                    <td>${monthLabel}</td>
                    <td class="text-end border-start ${this.profitClass(row.cash)}">${formatCurrency(row.cash || 0)}</td>
                    <td class="text-end text-muted">${row.cashSessions || 0}</td>
                    <td class="text-end border-start ${this.profitClass(row.tournament)}">${formatCurrency(row.tournament || 0)}</td>
                    <td class="text-end text-muted">${row.tournamentSessions || 0}</td>
                    <td class="text-end border-start ${this.profitClass(row.online)}">${formatCurrency(row.online || 0)}</td>
                    <td class="text-end text-muted">${row.onlineTransactions || 0}</td>
                    <td class="text-end border-start fw-bold ${this.profitClass(row.total)}">${formatCurrency(row.total || 0)}</td>
                    <td class="text-end fw-bold">${row.totalSessions || 0}</td>
                </tr>
            `;
        }).join('');

        // Mobile cards
        cardContainer.innerHTML = data.map(row => {
            const [year, month] = row.month.split('-');
            const monthLabel = `${monthNames[parseInt(month) - 1]} ${year}`;

            return this.createMobileMonthCard(monthLabel, row);
        }).join('');
    }

    renderYearlySummary(data) {
        const tbody = document.getElementById('yearlySummaryBody');
        const cardContainer = document.getElementById('yearlySummaryCards');

        if (!data || data.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="text-center py-4 text-muted">No data available</td></tr>`;
            if (cardContainer) cardContainer.innerHTML = `<div class="text-center py-4 text-muted">No data available</div>`;
            return;
        }

        // Desktop table
        tbody.innerHTML = data.map(row => {
            return `
                <tr>
                    <td class="fw-bold">${row.year}</td>
                    <td class="text-end border-start ${this.profitClass(row.cash)}">${formatCurrency(row.cash || 0)}</td>
                    <td class="text-end text-muted">${row.cashSessions || 0}</td>
                    <td class="text-end border-start ${this.profitClass(row.tournament)}">${formatCurrency(row.tournament || 0)}</td>
                    <td class="text-end text-muted">${row.tournamentSessions || 0}</td>
                    <td class="text-end border-start ${this.profitClass(row.online)}">${formatCurrency(row.online || 0)}</td>
                    <td class="text-end text-muted">${row.onlineTransactions || 0}</td>
                    <td class="text-end border-start fw-bold ${this.profitClass(row.total)}">${formatCurrency(row.total || 0)}</td>
                    <td class="text-end fw-bold">${row.totalSessions || 0}</td>
                </tr>
            `;
        }).join('');

        // Mobile cards
        if (cardContainer) {
            cardContainer.innerHTML = data.map(row => {
                return this.createMobileMonthCard(row.year, row);
            }).join('');
        }
    }

    createMobileMonthCard(label, row) {
        const totalClass = this.profitClass(row.total);
        const categories = [];
        if (row.cash) categories.push(`<span class="${this.profitClass(row.cash)}">Cash: ${formatCurrency(row.cash)}</span> <small class="text-muted">(${row.cashSessions || 0})</small>`);
        if (row.tournament) categories.push(`<span class="${this.profitClass(row.tournament)}">Tourn: ${formatCurrency(row.tournament)}</span> <small class="text-muted">(${row.tournamentSessions || 0})</small>`);
        if (row.online) categories.push(`<span class="${this.profitClass(row.online)}">Online: ${formatCurrency(row.online)}</span> <small class="text-muted">(${row.onlineTransactions || 0} txn)</small>`);

        const sessionLabel = row.totalSessions === 1 ? 'session' : 'sessions';
        const txnNote = row.onlineTransactions ? `, ${row.onlineTransactions} txn` : '';

        return `
            <div class="card mb-2 mobile-month-card">
                <div class="card-body py-2 px-3">
                    <div class="d-flex justify-content-between align-items-center mb-1">
                        <strong>${label}</strong>
                        <span class="fw-bold ${totalClass}" style="font-size: 1.1rem;">${formatCurrency(row.total || 0)}</span>
                    </div>
                    <div class="d-flex flex-wrap gap-3" style="font-size: 0.85rem;">
                        ${categories.join('')}
                    </div>
                    <small class="text-muted">${row.totalSessions || 0} ${sessionLabel}${txnNote}</small>
                </div>
            </div>
        `;
    }

    profitClass(value) {
        if (!value || value === 0) return 'text-muted';
        return value > 0 ? 'text-success' : 'text-danger';
    }

    async logout() {
        try {
            const response = await fetch('/api/auth/logout', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
            });
            
            if (response.ok) {
                // Redirect to login page
                window.location.href = '/login';
            } else {
                showError('Logout failed');
            }
        } catch (error) {
            console.error('Logout error:', error);
            showError('Logout failed');
        }
    }

    async initProgressChart() {
        try {
            await this.updateProgressChart();
        } catch (error) {
            console.error('Failed to initialize progress chart:', error);
        }
    }

    async updateProgressChart() {
        try {
            // Filter sessions from already-loaded data
            let chartSessions = this.sessions.filter(s => !s.isActive && s.profit !== null && s.profit !== undefined);

            // Filter by category
            if (this.chartFilter !== 'all') {
                chartSessions = chartSessions.filter(s => s.gameType === this.chartFilter);
            }

            // Filter by period
            if (this.chartPeriod !== 'all') {
                const now = new Date();
                let cutoff = new Date();
                switch (this.chartPeriod) {
                    case '1m': cutoff.setMonth(now.getMonth() - 1); break;
                    case '3m': cutoff.setMonth(now.getMonth() - 3); break;
                    case '6m': cutoff.setMonth(now.getMonth() - 6); break;
                    case '12m': cutoff.setFullYear(now.getFullYear() - 1); break;
                }
                chartSessions = chartSessions.filter(s => new Date(s.date) >= cutoff);
            }

            // Sort oldest first
            chartSessions.sort((a, b) => new Date(a.date) - new Date(b.date));

            // Build data points
            const labels = [];
            const cumulativeProfits = [];
            const pointColors = [];
            const sessionProfits = [];
            let cumulative = 0;

            chartSessions.forEach(session => {
                const date = new Date(session.date);
                labels.push(date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
                const profit = session.profit || 0;
                cumulative += profit;
                cumulativeProfits.push(cumulative);
                sessionProfits.push(profit);
                pointColors.push(profit >= 0 ? 'rgb(34, 197, 94)' : 'rgb(239, 68, 68)');
            });

            if (chartSessions.length === 0) {
                labels.push('No data');
                cumulativeProfits.push(0);
                pointColors.push('rgb(150, 150, 150)');
                sessionProfits.push(0);
            }

            const ctx = document.getElementById('yearProgressChart').getContext('2d');

            if (this.yearProgressChart) {
                this.yearProgressChart.destroy();
            }

            this.yearProgressChart = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: labels,
                    datasets: [
                        {
                            label: 'Cumulative P&L',
                            data: cumulativeProfits,
                            borderColor: 'rgb(75, 192, 192)',
                            backgroundColor: 'rgba(75, 192, 192, 0.1)',
                            fill: true,
                            tension: 0.2,
                            pointRadius: chartSessions.length > 80 ? 2 : 4,
                            pointHoverRadius: 6,
                            pointBackgroundColor: pointColors,
                            pointBorderColor: pointColors
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: {
                        mode: 'index',
                        intersect: false,
                    },
                    plugins: {
                        legend: {
                            display: false
                        },
                        tooltip: {
                            callbacks: {
                                label: function(context) {
                                    const idx = context.dataIndex;
                                    const session = sessionProfits[idx];
                                    const cumul = cumulativeProfits[idx];
                                    return [
                                        `Session: ${formatCurrency(session)}`,
                                        `Total: ${formatCurrency(cumul)}`
                                    ];
                                }
                            }
                        }
                    },
                    scales: {
                        x: {
                            display: true,
                            grid: { display: false },
                            ticks: {
                                maxRotation: 45,
                                minRotation: 0,
                                autoSkip: true,
                                maxTicksLimit: 20
                            }
                        },
                        y: {
                            type: 'linear',
                            display: true,
                            position: 'left',
                            title: {
                                display: true,
                                text: 'Cumulative P&L ($)'
                            },
                            ticks: {
                                callback: function(value) {
                                    return formatCurrency(value);
                                }
                            }
                        }
                    }
                }
            });
        } catch (error) {
            console.error('Failed to update progress chart:', error);
        }
    }
}

// Initialize app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.app = new PokerTracker();
});

// Service Worker registration for PWA
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js')
            .then((registration) => {
                console.log('SW registered: ', registration);
            })
            .catch((registrationError) => {
                console.log('SW registration failed: ', registrationError);
            });
    });
}