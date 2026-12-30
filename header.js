(function () {
    if (!window.showAlertModal && !document.querySelector('script[src*="systemDialog.js"]')) {
        const s = document.createElement('script');
        s.src = 'js/utils/systemDialog.js?v=3';
        document.head.appendChild(s);
    }
    if (!window.NotificacoesService && !document.querySelector('script[src*="NotificacoesService.js"]')) {
        const s = document.createElement('script');
        s.src = 'js/services/NotificacoesService.js?v=2';
        document.head.appendChild(s);
    }
})();

class AppHeader extends HTMLElement {
    async connectedCallback() {
        const placeholder = this.getAttribute('placeholder') || 'Buscar OS por Protocolo, Plaqueta ou Endereço...';
        const searchId = this.getAttribute('search-id') || 'search-input';
        const oninputAttr = this.getAttribute('oninput') ? `oninput="${this.getAttribute('oninput')}"` : '';
        const debounceMs = parseInt(this.getAttribute('debounce') || '350', 10);
        const searchContext = this.getAttribute('search-context') || 'painel';
        const hideSearch = this.getAttribute('hide-search') === 'true';
        const isSmartSearch = !hideSearch && this.getAttribute('smart-search') === 'true' && typeof window.SmartSearchBar === 'function' && typeof window.SmartSearchEngine === 'object';

        const searchBarHtml = hideSearch ? `<div class="flex-1"></div>` : (isSmartSearch ? `
    <div class="flex-1 flex items-center min-w-0 mr-2 sm:mr-4" style="max-width: 56rem;">
        <div class="relative w-full flex items-center gap-1.5" id="smart-search-wrapper">
            <style>#smart-chips-container::-webkit-scrollbar{display:none;}</style>
            <div class="flex-1 min-w-0 flex items-center flex-nowrap gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 bg-surface-container-low sm:bg-surface-container-lowest border border-outline-variant rounded-full sm:rounded-xl focus-within:ring-2 focus-within:ring-secondary focus-within:border-secondary transition-all duration-200 shadow-xs overflow-hidden" style="flex-wrap: nowrap;" id="smart-search-box">
                <button type="button" id="smart-mode-btn" class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition-all cursor-pointer shrink-0 select-none bg-surface-container-low text-on-surface-variant border-outline-variant" title="Modo de busca inteligente (clique para trocar)">
                    <span class="material-symbols-outlined text-[14px]" id="smart-mode-icon">auto_awesome</span>
                    <span id="smart-mode-label" class="hidden sm:inline">Auto</span>
                    <span class="material-symbols-outlined text-[13px] opacity-60">expand_more</span>
                </button>
                <div id="smart-chips-container" class="hidden flex items-center flex-nowrap gap-1 shrink-0 overflow-x-auto" style="flex-wrap: nowrap; max-width: 65%; scrollbar-width: none; -ms-overflow-style: none;"></div>
                <input class="flex-1 min-w-[90px] py-0.5 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 focus:border-0 font-body-md text-xs sm:text-sm text-on-surface placeholder:text-on-surface-variant/70" style="min-width: 90px;" id="${searchId}" placeholder="${placeholder}" type="text" autocomplete="off" ${oninputAttr}/>
                <span id="smart-kbd-hint" class="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-on-surface-variant/70 bg-surface-container-low border border-outline-variant/60 rounded shrink-0 select-none">Ctrl+K</span>
                <button type="button" id="smart-clear-btn" class="hidden p-0.5 rounded-full text-on-surface-variant hover:text-error hover:bg-error-container/50 transition-colors cursor-pointer shrink-0 flex items-center justify-center" title="Limpar busca">
                    <span class="material-symbols-outlined text-[16px]">close</span>
                </button>
            </div>
            <button type="button" id="smart-help-btn" class="w-9 h-9 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-secondary hover:border-secondary/50 hover:bg-secondary/5 transition-all hidden sm:flex items-center justify-center shrink-0 cursor-pointer active:scale-95 shadow-xs" title="Como usar a Busca Inteligente (atalhos e exemplos)">
                <span class="material-symbols-outlined text-[19px]">help</span>
            </button>

            <!-- Popover de Sugestões e Troca de Modo -->
            <div id="smart-search-popover" class="hidden absolute left-0 right-10 top-full mt-2 max-sm:fixed max-sm:inset-x-2 max-sm:top-[60px] max-sm:right-2 max-sm:w-auto max-sm:max-h-[76dvh] max-sm:overflow-y-auto bg-surface-container-lowest border border-outline-variant rounded-xl shadow-2xl z-50 p-3 animate-fade-in-up"></div>

            <!-- Popover de Ajuda (?) -->
            <div id="smart-help-popover" class="hidden absolute left-0 right-0 top-full mt-2 max-sm:fixed max-sm:inset-x-2 max-sm:top-[60px] max-sm:right-2 max-sm:w-auto max-sm:max-h-[76dvh] max-sm:overflow-y-auto bg-surface-container-lowest border border-outline-variant rounded-xl shadow-2xl z-50 p-4 animate-fade-in-up"></div>
        </div>
    </div>` : `
    <div class="flex-1 flex items-center min-w-0 mr-2 sm:mr-4">
        <div class="relative w-full max-w-md focus-within:ring-2 focus-within:ring-secondary rounded-lg transition-shadow duration-200">
            <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant">search</span>
            <input class="w-full pl-10 pr-4 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-secondary transition-colors duration-200" id="${searchId}" placeholder="${placeholder}" type="text" ${oninputAttr}/>
        </div>
    </div>`);

        this.innerHTML = `
<header class="bg-surface dark:bg-surface-container docked full-width top-0 h-16 border-b border-outline-variant dark:border-outline flex justify-between items-center px-container-padding ml-[260px] w-[calc(100%-260px)] z-10 fixed transition-all duration-300" id="top-header">
    <button type="button" id="mobile-menu-btn" onclick="window.openMobileSidebar()" class="lg:hidden mr-1.5 sm:mr-2 p-1.5 min-w-[40px] min-h-[40px] rounded-xl text-on-surface-variant hover:bg-surface-container-high hover:text-secondary active:scale-95 transition-all flex items-center justify-center shrink-0 cursor-pointer" title="Abrir Menu" aria-label="Abrir Menu"><span class="material-symbols-outlined text-[22px] icon-default">menu</span></button>
    ${searchBarHtml}
    <div class="flex items-center gap-0.5 sm:gap-3 shrink-0">
        <!-- Central de Notificações In-App -->
        <div class="relative inline-block text-left" id="notifications-menu-container">
            <button type="button" onclick="window.toggleNotificationsDropdown(event)" id="notifications-bell-btn" class="text-on-surface-variant hover:bg-surface-container-highest transition-all duration-200 p-2 rounded-full flex items-center justify-center active:scale-90 hover:text-secondary cursor-pointer relative" title="Notificações do Sistema" aria-label="Notificações do Sistema">
                <span class="material-symbols-outlined text-[22px] icon-default">notifications</span>
                <span id="notifications-badge" class="hidden absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-error text-on-error text-[10px] font-bold flex items-center justify-center leading-none border-2 border-surface shadow-xs">0</span>
            </button>

            <!-- Dropdown da Central de Notificações -->
            <div class="hidden absolute right-0 mt-2 w-96 max-w-[calc(100vw-2rem)] max-sm:fixed max-sm:inset-x-2 max-sm:top-[60px] max-sm:w-auto max-sm:max-w-none max-sm:max-h-[78dvh] bg-surface-container-lowest border border-outline-variant rounded-xl shadow-2xl z-50 overflow-hidden" id="notifications-dropdown">
                <div class="px-4 py-3 border-b border-outline-variant/60 bg-surface-container-low/60 flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                        <span class="material-symbols-outlined text-[19px] text-secondary">notifications_active</span>
                        <h3 class="text-sm font-bold text-on-surface truncate">Notificações</h3>
                        <span id="notifications-header-count" class="hidden px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-error/10 text-error">0</span>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                        <button type="button" id="notifications-mark-all-btn" onclick="window.marcarTodasNotificacoesLidas(event)" class="hidden text-[11px] font-semibold text-secondary hover:bg-secondary/10 px-2 py-1 rounded-md transition-colors cursor-pointer" title="Marcar todas como lidas">
                            Ler todas
                        </button>
                        <button type="button" onclick="window.recarregarNotificacoesHeader(event)" class="p-1 rounded-md text-on-surface-variant hover:text-secondary hover:bg-surface-container-highest transition-colors cursor-pointer flex items-center justify-center" title="Atualizar notificações">
                            <span class="material-symbols-outlined text-[17px]" id="notifications-refresh-icon">refresh</span>
                        </button>
                    </div>
                </div>

                <!-- Abas de Filtro -->
                <div class="px-3 py-2 border-b border-outline-variant/40 flex items-center gap-1.5 bg-surface-container-lowest">
                    <button type="button" id="notif-filter-nao-lidas" onclick="window.definirFiltroNotificacoes('nao_lidas', event)" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-secondary/10 text-secondary transition-colors cursor-pointer">
                        Não lidas
                    </button>
                    <button type="button" id="notif-filter-todas" onclick="window.definirFiltroNotificacoes('todas', event)" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer">
                        Todas
                    </button>
                </div>

                <!-- Lista de Notificações -->
                <div id="notifications-list" class="max-h-[400px] overflow-y-auto divide-y divide-outline-variant/40">
                    <div class="p-6 text-center text-xs text-on-surface-variant">
                        Carregando notificações...
                    </div>
                </div>
            </div>
        </div>
        <button class="text-on-surface-variant hover:bg-surface-container-highest transition-all duration-200 p-2 rounded-full hidden sm:flex items-center justify-center active:scale-90 hover:text-secondary cursor-pointer" title="Ajuda">
            <span class="material-symbols-outlined">help</span>
        </button>
        
        <!-- Menu do Usuário com Dropdown e Logout -->
        <div class="relative inline-block text-left" id="user-menu-container">
            <button onclick="window.toggleUserDropdown(event)" class="text-on-surface-variant hover:bg-surface-container-highest transition-all duration-200 p-2 rounded-full flex items-center justify-center active:scale-90 hover:text-secondary cursor-pointer" id="user-profile-button" title="Perfil do Usuário">
                <span class="material-symbols-outlined text-[22px] sm:text-[24px] icon-default">account_circle</span>
            </button>

            <!-- Dropdown Menu -->
            <div class="absolute right-0 mt-2 w-64 max-sm:fixed max-sm:inset-x-2 max-sm:top-[60px] max-sm:w-auto max-sm:max-w-none max-sm:max-h-[78dvh] bg-surface-container-lowest border border-outline-variant rounded-xl shadow-xl z-50 p-2 animate-fade-in-up hidden" id="user-profile-dropdown">
                <div class="px-3 py-2 border-b border-outline-variant mb-1">
                    <p class="font-semibold text-xs text-on-surface truncate" id="dropdown-user-name">Carregando...</p>
                    <p class="text-[11px] text-on-surface-variant truncate" id="dropdown-user-email">...</p>
                    <span class="inline-block mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-secondary/10 text-secondary uppercase tracking-wider" id="dropdown-user-role">ADMIN</span>
                </div>
                
                <button onclick="if(window.AuthGuard)window.AuthGuard.logout();else window.location.href='Login.html';" class="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-error hover:bg-error-container/60 rounded-lg transition-colors cursor-pointer text-left">
                    <span class="material-symbols-outlined text-[18px]">logout</span>
                    <span>Sair do Sistema</span>
                </button>
            </div>
        </div>
    </div>
</header>`;

        if (!hideSearch && isSmartSearch) {
            window.smartSearchBar = new window.SmartSearchBar({ inputId: searchId, context: searchContext });
        } else if (!hideSearch) {
            const inputEl = this.querySelector(`#${searchId}`);
            if (inputEl && debounceMs > 0) {
                let debounceTimer = null;
                inputEl.addEventListener('input', (e) => {
                    if (e._isDebounced) return;
                    e.stopImmediatePropagation();
                    clearTimeout(debounceTimer);
                    debounceTimer = setTimeout(() => {
                        const debouncedEvent = new Event('input', { bubbles: true });
                        debouncedEvent._isDebounced = true;
                        inputEl.dispatchEvent(debouncedEvent);
                    }, debounceMs);
                }, true);
            }
        }

        await this.initUserProfile();
        this.initNotificationsCenter();
    }

    initNotificationsCenter() {
        const start = async () => {
            if (!window.NotificacoesService) return;
            await window._notificacoesCenter.init();
        };

        if (window.NotificacoesService) {
            start();
        } else {
            let tentativas = 0;
            const timer = setInterval(() => {
                tentativas++;
                if (window.NotificacoesService) {
                    clearInterval(timer);
                    start();
                } else if (tentativas >= 30) {
                    clearInterval(timer);
                }
            }, 150);
        }
    }

    async initUserProfile() {
        if (window.AuthGuard && typeof window.AuthGuard.requireAuth === 'function') {
            try {
                const authData = await window.AuthGuard.requireAuth();
                if (authData && (authData.profile || authData.user)) {
                    const profile = authData.profile || {};
                    const user = authData.user || {};

                    const nameEl = this.querySelector('#dropdown-user-name');
                    const emailEl = this.querySelector('#dropdown-user-email');
                    const roleEl = this.querySelector('#dropdown-user-role');

                    if (nameEl) nameEl.textContent = profile.nome || user.email?.split('@')[0] || 'Administrador';
                    if (emailEl) emailEl.textContent = profile.email || user.email || '';
                    if (roleEl) roleEl.textContent = (profile.role || 'admin').toUpperCase();
                }
            } catch (e) {
                console.warn('⚠️ Erro ao carregar perfil do usuário no header:', e);
            }
        }
    }
}

// Global helper to toggle user profile dropdown menu
window.toggleUserDropdown = function(event) {
    if (event) event.stopPropagation();
    const notifDropdown = document.getElementById('notifications-dropdown');
    if (notifDropdown) notifDropdown.classList.add('hidden');
    const dropdown = document.getElementById('user-profile-dropdown');
    if (dropdown) {
        dropdown.classList.toggle('hidden');
    }
};

// Close dropdowns when clicking anywhere outside
if (!window._userDropdownClickListenerBound) {
    window._userDropdownClickListenerBound = true;
    document.addEventListener('click', (e) => {
        const container = document.getElementById('user-menu-container');
        const dropdown = document.getElementById('user-profile-dropdown');
        if (dropdown && container && !container.contains(e.target)) {
            dropdown.classList.add('hidden');
        }

        const notifContainer = document.getElementById('notifications-menu-container');
        const notifDropdown = document.getElementById('notifications-dropdown');
        if (notifDropdown && notifContainer && !notifContainer.contains(e.target)) {
            notifDropdown.classList.add('hidden');
        }
    });
}

customElements.define('app-header', AppHeader);

// =========================================================================
// CENTRAL DE NOTIFICAÇÕES IN-APP (Sino no Cabeçalho)
// =========================================================================
window._notificacoesCenter = {
    itens: [],
    filtro: 'nao_lidas',
    tabelaAusente: false,
    carregando: false,
    iniciado: false,
    ultimoRefreshMs: 0,

    escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    getEstiloSeveridade(notif) {
        const tipo = String(notif?.tipo || '').toLowerCase();
        const sev = String(notif?.severidade || 'info').toLowerCase();

        if (tipo.includes('desconsiderad')) {
            return {
                icon: 'block',
                bgClass: 'bg-rose-100 text-rose-700',
                badgeClass: 'bg-rose-50 text-rose-700 border-rose-200'
            };
        }
        if (tipo.includes('reconsiderad')) {
            return {
                icon: 'undo',
                bgClass: 'bg-emerald-100 text-emerald-700',
                badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200'
            };
        }
        if (tipo === 'prorrogacao_aprovada') {
            return {
                icon: 'more_time',
                bgClass: 'bg-emerald-100 text-emerald-700',
                badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200'
            };
        }
        if (tipo === 'prorrogacao_parcial') {
            return {
                icon: 'more_time',
                bgClass: 'bg-amber-100 text-amber-700',
                badgeClass: 'bg-amber-50 text-amber-700 border-amber-200'
            };
        }
        if (tipo === 'prorrogacao_rejeitada') {
            return {
                icon: 'event_busy',
                bgClass: 'bg-rose-100 text-rose-700',
                badgeClass: 'bg-rose-50 text-rose-700 border-rose-200'
            };
        }
        if (tipo === 'os_reaberta' || tipo.includes('reabert')) {
            return {
                icon: 'replay',
                bgClass: 'bg-secondary-fixed text-on-secondary-fixed-variant',
                badgeClass: 'bg-secondary-fixed/60 text-on-secondary-fixed-variant border-secondary/20'
            };
        }
        if (tipo === 'glosa_aplicada') {
            return {
                icon: 'gavel',
                bgClass: 'bg-rose-100 text-rose-700',
                badgeClass: 'bg-rose-50 text-rose-700 border-rose-200'
            };
        }
        if (tipo === 'glosa_anistiada') {
            return {
                icon: 'verified',
                bgClass: 'bg-emerald-100 text-emerald-700',
                badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200'
            };
        }
        if (tipo === 'glosa_reativada') {
            return {
                icon: 'gavel',
                bgClass: 'bg-amber-100 text-amber-700',
                badgeClass: 'bg-amber-50 text-amber-700 border-amber-200'
            };
        }
        if (sev === 'error') {
            return { icon: 'error', bgClass: 'bg-rose-100 text-rose-700', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' };
        }
        if (sev === 'warning') {
            return { icon: 'warning', bgClass: 'bg-amber-100 text-amber-700', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' };
        }
        if (sev === 'success') {
            return { icon: 'check_circle', bgClass: 'bg-emerald-100 text-emerald-700', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
        }
        return { icon: 'notifications', bgClass: 'bg-secondary/10 text-secondary', badgeClass: 'bg-secondary/10 text-secondary border-secondary/20' };
    },

    async init() {
        if (this.iniciado) {
            this.render();
            return;
        }
        this.iniciado = true;

        await this.carregar(true);

        if (window.NotificacoesService && typeof window.NotificacoesService.iniciarTempoReal === 'function') {
            window.NotificacoesService.iniciarTempoReal((nova) => {
                if (!nova || !nova.id) return;
                const jaExiste = this.itens.some(item => item.id === nova.id);
                if (!jaExiste) {
                    this.itens.unshift(nova);
                    if (this.itens.length > 50) this.itens.pop();
                    this.render();
                    this.exibirToast(nova);
                }
            });
        }

        // Atualização leve ao retornar para a aba (máximo 1x a cada 60s para preservar egress)
        if (!window._notificacoesFocusBound) {
            window._notificacoesFocusBound = true;
            window.addEventListener('focus', () => {
                const agora = Date.now();
                if (agora - this.ultimoRefreshMs > 60000) {
                    this.carregar(false);
                }
            });
        }
    },

    async carregar(force = false) {
        if (!window.NotificacoesService) return;
        if (this.carregando && !force) return;

        this.carregando = true;
        this.ultimoRefreshMs = Date.now();
        const refreshIcon = document.getElementById('notifications-refresh-icon');
        if (refreshIcon) refreshIcon.classList.add('animate-spin');

        try {
            const res = await window.NotificacoesService.listarNotificacoes({ limite: 30 });
            this.itens = res.itens || [];
            this.tabelaAusente = Boolean(res.tabelaAusente);
        } finally {
            this.carregando = false;
            if (refreshIcon) refreshIcon.classList.remove('animate-spin');
            this.render();
        }
    },

    render() {
        const badgeEl = document.getElementById('notifications-badge');
        const headerCountEl = document.getElementById('notifications-header-count');
        const markAllBtn = document.getElementById('notifications-mark-all-btn');
        const listEl = document.getElementById('notifications-list');
        const btnTodas = document.getElementById('notif-filter-todas');
        const btnNaoLidas = document.getElementById('notif-filter-nao-lidas');

        const naoLidas = this.itens.reduce((acc, n) => acc + (n.lida ? 0 : 1), 0);

        if (badgeEl) {
            if (naoLidas > 0) {
                badgeEl.textContent = naoLidas > 99 ? '99+' : String(naoLidas);
                badgeEl.classList.remove('hidden');
            } else {
                badgeEl.classList.add('hidden');
            }
        }

        if (headerCountEl) {
            if (naoLidas > 0) {
                headerCountEl.textContent = `${naoLidas} nova${naoLidas > 1 ? 's' : ''}`;
                headerCountEl.classList.remove('hidden');
            } else {
                headerCountEl.classList.add('hidden');
            }
        }

        if (markAllBtn) {
            if (naoLidas > 0) {
                markAllBtn.classList.remove('hidden');
            } else {
                markAllBtn.classList.add('hidden');
            }
        }

        if (btnTodas && btnNaoLidas) {
            if (this.filtro === 'todas') {
                btnTodas.className = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-secondary/10 text-secondary transition-colors cursor-pointer';
                btnNaoLidas.className = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer';
            } else {
                btnNaoLidas.className = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-secondary/10 text-secondary transition-colors cursor-pointer';
                btnTodas.className = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer';
            }
        }

        if (!listEl) return;

        if (this.tabelaAusente) {
            listEl.innerHTML = `
                <div class="p-6 text-center">
                    <span class="material-symbols-outlined text-[32px] text-amber-500 mb-1">database</span>
                    <p class="text-xs font-semibold text-on-surface">Tabela de notificações pendente</p>
                    <p class="text-[11px] text-on-surface-variant mt-1">Execute o script <code class="font-mono bg-surface-container-high px-1 py-0.5 rounded">scripts/sql/03_notificacoes_sistema.sql</code> no banco para ativar a central.</p>
                </div>`;
            return;
        }

        const filtrados = this.filtro === 'nao_lidas'
            ? this.itens.filter(n => !n.lida)
            : this.itens;

        if (filtrados.length === 0) {
            listEl.innerHTML = `
                <div class="p-8 text-center">
                    <span class="material-symbols-outlined text-[36px] text-on-surface-variant/40 mb-1.5">notifications_off</span>
                    <p class="text-xs font-semibold text-on-surface-variant">${this.filtro === 'nao_lidas' ? 'Nenhuma notificação não lida' : 'Nenhuma notificação por enquanto'}</p>
                    <p class="text-[11px] text-on-surface-variant/75 mt-1">Alertas do sistema aparecerão aqui automaticamente.</p>
                </div>`;
            return;
        }

        listEl.innerHTML = filtrados.map((n) => {
            const estilo = this.getEstiloSeveridade(n);
            const tempo = window.NotificacoesService ? window.NotificacoesService.formatarTempoRelativo(n.criado_em) : '';
            const tituloSafe = this.escapeHtml(n.titulo);
            const mensagemSafe = this.escapeHtml(n.mensagem);
            const autorSafe = n.autor_nome ? this.escapeHtml(n.autor_nome) : '';
            const protSafe = n.protocolo ? this.escapeHtml(n.protocolo) : '';
            const unreadBg = n.lida ? 'bg-surface-container-lowest hover:bg-surface-container-low/70' : 'bg-secondary/5 hover:bg-secondary/10';

            return `
                <button type="button" onclick="window.abrirNotificacaoItem('${this.escapeHtml(n.id)}', event)" class="w-full text-left px-4 py-3 transition-colors cursor-pointer flex items-start gap-3 ${unreadBg}">
                    <div class="w-8 h-8 rounded-lg ${estilo.bgClass} flex items-center justify-center shrink-0 mt-0.5">
                        <span class="material-symbols-outlined text-[18px]">${estilo.icon}</span>
                    </div>
                    <div class="flex-1 min-w-0">
                        <div class="flex items-start justify-between gap-2">
                            <p class="text-xs ${n.lida ? 'font-medium text-on-surface/90' : 'font-bold text-on-surface'} leading-snug">${tituloSafe}</p>
                            ${!n.lida ? '<span class="w-2 h-2 rounded-full bg-secondary shrink-0 mt-1" title="Não lida"></span>' : ''}
                        </div>
                        <p class="text-[11px] text-on-surface-variant mt-0.5 leading-relaxed break-words">${mensagemSafe}</p>
                        <div class="flex items-center flex-wrap gap-x-2 gap-y-1 mt-1.5 text-[10px] text-on-surface-variant/80">
                            ${protSafe ? `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border font-mono font-semibold ${estilo.badgeClass}">OS #${protSafe}</span>` : ''}
                            ${autorSafe ? `<span class="truncate max-w-[150px]">Por: ${autorSafe}</span>` : ''}
                            ${tempo ? `<span class="ml-auto shrink-0">${this.escapeHtml(tempo)}</span>` : ''}
                        </div>
                    </div>
                </button>`;
        }).join('');
    },

    async abrirItem(id) {
        const notif = this.itens.find(n => n.id === id);
        if (!notif) return;

        if (!notif.lida) {
            notif.lida = true;
            this.render();
            if (window.NotificacoesService) {
                window.NotificacoesService.marcarComoLida(id);
            }
        }

        const dropdown = document.getElementById('notifications-dropdown');
        if (dropdown) dropdown.classList.add('hidden');

        if (String(notif.tipo || '').startsWith('prorrogacao_')) {
            const aba = notif.tipo === 'prorrogacao_rejeitada' ? 'rejeitadas' : 'aprovadas';
            if (window.prorrogacoesController && typeof window.prorrogacoesController.abrirModalAcompanhamento === 'function' && document.getElementById('modalAcompanharProrrogacoes')) {
                window.prorrogacoesController.abrirModalAcompanhamento(aba);
                return;
            }
            if (notif.link_destino) {
                window.location.href = notif.link_destino;
                return;
            }
        }

        if (notif.protocolo && typeof window.abrirDetalhesOSModal === 'function') {
            window.abrirDetalhesOSModal(notif.protocolo);
            return;
        }

        if (notif.link_destino) {
            window.location.href = notif.link_destino;
        } else if (notif.protocolo) {
            const ctx = window.NotificacoesService ? await window.NotificacoesService.getContextoUsuario() : null;
            const destinoBase = ctx && ctx.role === 'manutentor' ? 'Painel-Manutentor.html' : 'Painel.html';
            window.location.href = `${destinoBase}?protocolo=${encodeURIComponent(notif.protocolo)}`;
        }
    },

    async marcarTodas() {
        const naoLidasIds = this.itens.filter(n => !n.lida).map(n => n.id);
        if (naoLidasIds.length === 0) return;

        this.itens.forEach(n => { n.lida = true; });
        this.render();

        if (window.NotificacoesService) {
            await window.NotificacoesService.marcarTodasComoLidas(naoLidasIds);
        }
    },

    exibirToast(notif) {
        const existing = document.getElementById('sistema-notificacao-toast');
        if (existing) existing.remove();

        const estilo = this.getEstiloSeveridade(notif);
        const toast = document.createElement('div');
        toast.id = 'sistema-notificacao-toast';
        toast.className = 'fixed bottom-20 left-3 right-3 sm:left-auto sm:bottom-5 sm:right-5 sm:w-80 z-[9999] bg-surface-container-lowest border border-outline-variant rounded-xl shadow-2xl p-3.5 flex items-start gap-3 transition-all duration-300';
        toast.innerHTML = `
            <div class="w-9 h-9 rounded-lg ${estilo.bgClass} flex items-center justify-center shrink-0">
                <span class="material-symbols-outlined text-[20px]">${estilo.icon}</span>
            </div>
            <div class="flex-1 min-w-0">
                <div class="flex items-start justify-between gap-2">
                    <p class="text-xs font-bold text-on-surface leading-snug">${this.escapeHtml(notif.titulo)}</p>
                    <button type="button" onclick="this.closest('#sistema-notificacao-toast')?.remove()" class="text-on-surface-variant hover:text-on-surface p-0.5 -mt-0.5 cursor-pointer" aria-label="Fechar">
                        <span class="material-symbols-outlined text-[16px]">close</span>
                    </button>
                </div>
                <p class="text-[11px] text-on-surface-variant mt-0.5 line-clamp-2">${this.escapeHtml(notif.mensagem)}</p>
                ${notif.protocolo ? `<button type="button" onclick="window.abrirNotificacaoItem('${this.escapeHtml(notif.id)}', event); this.closest('#sistema-notificacao-toast')?.remove();" class="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-secondary hover:underline cursor-pointer"><span>Abrir OS #${this.escapeHtml(notif.protocolo)}</span><span class="material-symbols-outlined text-[14px]">open_in_new</span></button>` : ''}
            </div>
        `;
        document.body.appendChild(toast);

        setTimeout(() => {
            if (toast && toast.parentNode) {
                toast.style.opacity = '0';
                toast.style.transform = 'translateY(8px)';
                setTimeout(() => toast.remove(), 300);
            }
        }, 8000);
    }
};

window.toggleNotificationsDropdown = function(event) {
    if (event) event.stopPropagation();
    const userDropdown = document.getElementById('user-profile-dropdown');
    if (userDropdown) userDropdown.classList.add('hidden');

    const dropdown = document.getElementById('notifications-dropdown');
    if (!dropdown) return;

    const vaiAbrir = dropdown.classList.contains('hidden');
    dropdown.classList.toggle('hidden');
    if (vaiAbrir && window._notificacoesCenter) {
        window._notificacoesCenter.carregar(false);
    }
};

window.definirFiltroNotificacoes = function(filtro, event) {
    if (event) event.stopPropagation();
    if (!window._notificacoesCenter) return;
    window._notificacoesCenter.filtro = filtro;
    window._notificacoesCenter.render();
};

window.recarregarNotificacoesHeader = function(event) {
    if (event) event.stopPropagation();
    if (window._notificacoesCenter) {
        window._notificacoesCenter.carregar(true);
    }
};

window.marcarTodasNotificacoesLidas = function(event) {
    if (event) event.stopPropagation();
    if (window._notificacoesCenter) {
        window._notificacoesCenter.marcarTodas();
    }
};

window.abrirNotificacaoItem = function(id, event) {
    if (event) event.stopPropagation();
    if (window._notificacoesCenter) {
        window._notificacoesCenter.abrirItem(id);
    }
};

// Mantido para retrocompatibilidade caso alguma tela chame diretamente
window.solicitarNotificacoesPush = async function(event) {
    if (event) event.stopPropagation();
    window.toggleNotificationsDropdown(event);
};

