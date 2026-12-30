// Carregamento automático do Gerenciador Global de Pilha de Modais, Zoom de Imagens e Galeria Unificada
(function ensureGlobalModalUtilitiesLoaded() {
    const scripts = [
        { match: 'modalManager.js', src: 'js/utils/modalManager.js?v=2', ready: () => window.ModalStackManager && window.ModalStackManager.__initialized },
        { match: 'imageZoom.js', src: 'js/utils/imageZoom.js?v=2', ready: () => window.ImageZoomViewer && window.ImageZoomViewer.__initialized },
        { match: 'galeriaFotosModal.js', src: 'js/utils/galeriaFotosModal.js?v=2', ready: () => Boolean(window.__galeriaFotosModalReady) },
        { match: 'mobileTableCards.js', src: 'js/utils/mobileTableCards.js?v=3', ready: () => window.MobileTableCards && window.MobileTableCards.__initialized }
    ];
    for (const item of scripts) {
        if (item.ready()) continue;
        if (document.querySelector(`script[src*="${item.match}"]`)) continue;
        const s = document.createElement('script');
        s.src = item.src;
        s.async = false;
        document.head.appendChild(s);
    }
})();

class AppSidebar extends HTMLElement {
    _scheduleRender() {
        if (this._renderPending) return;
        this._renderPending = true;
        requestAnimationFrame(() => {
            this._renderPending = false;
            this.render();
        });
    }

    async connectedCallback() {
        try {
            document.head.querySelectorAll('style:not([id])').forEach(s => {
                s.setAttribute('data-spa-page-style', 'true');
            });
        } catch (e) {}
        // Ouve evento de autenticação pronta para re-renderizar o menu com base no perfil do usuário
        this._authListener = () => this._scheduleRender();
        window.addEventListener('auth-ready', this._authListener);

        if (window.AuthGuard) {
            try {
                await window.AuthGuard.requireAuth();
            } catch (e) {
                console.warn('⚠️ [Sidebar] Erro ao obter dados do usuário via AuthGuard:', e);
            }
        }
        this._scheduleRender();
    }

    disconnectedCallback() {
        if (this._authListener) {
            window.removeEventListener('auth-ready', this._authListener);
        }
    }

    render() {
        // 1. Verificar estado vindo pela URL (?sidebar=collapsed ou ?sidebar=expanded)
        const urlParams = new URLSearchParams(window.location.search);
        const urlSidebarState = urlParams.get('sidebar');

        let isCollapsed = true;

        if (urlSidebarState === 'collapsed') {
            isCollapsed = true;
        } else if (urlSidebarState === 'expanded') {
            isCollapsed = false;
        } else {
            // 2. Fallback para localStorage/sessionStorage (para servidores HTTP)
            try {
                const savedState = localStorage.getItem('sidebar-collapsed') || sessionStorage.getItem('sidebar-collapsed');
                if (savedState !== null) {
                    isCollapsed = savedState === 'true';
                } else {
                    isCollapsed = document.body.classList.contains('sidebar-collapsed');
                }
            } catch (e) {
                isCollapsed = document.body.classList.contains('sidebar-collapsed');
            }
        }

        // Aplicar estado no body
        if (isCollapsed) {
            document.body.classList.add('sidebar-collapsed');
        } else {
            document.body.classList.remove('sidebar-collapsed');
        }

        // Salvar estado atual
        try {
            localStorage.setItem('sidebar-collapsed', isCollapsed);
            sessionStorage.setItem('sidebar-collapsed', isCollapsed);
        } catch (e) {}

        const activePage = this.getAttribute('active') || 'painel';
        const attrMode = this.getAttribute('mode') || '';
        const stateQuery = isCollapsed ? '?sidebar=collapsed' : '?sidebar=expanded';

        // Detectar se deve exibir a visão alternativa do Manutentor
        const currentPath = decodeURIComponent(window.location.pathname || '').toLowerCase();
        const isManutentorPath = currentPath.includes('manutentor') || activePage.includes('manutentor') || attrMode === 'manutentor';
        
        let isCampoUser = false;
        let isManutentorUser = false;
        if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
            const role = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
            isCampoUser = ['campo', 'executor', 'tecnico', 'operador', 'operacional'].includes(role);
            isManutentorUser = role === 'manutentor';
        }

        const isRestrictedMode = isManutentorPath || isCampoUser || isManutentorUser || document.body.classList.contains('manutentor-view');

        const escapeHtml = (str) => String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');

        const cachedAuth = (window.AuthGuard && window.AuthGuard._cachedAuthData) || null;
        const cachedProfile = (cachedAuth && cachedAuth.profile) || {};
        const cachedUser = (cachedAuth && cachedAuth.user) || {};
        const rawUserName = cachedProfile.nome || (cachedUser.email ? cachedUser.email.split('@')[0] : '') || 'Usuário';
        const rawUserEmail = cachedProfile.email || cachedUser.email || '';
        let rawUserRole = cachedProfile.role || '';
        if (!rawUserRole && cachedAuth && window.AuthGuard && typeof window.AuthGuard.getUserRole === 'function') {
            rawUserRole = window.AuthGuard.getUserRole(cachedAuth.user, cachedAuth.profile) || '';
        }
        const userRoleStr = String(rawUserRole || 'USER').toUpperCase();
        const nameParts = String(rawUserName).trim().split(/\s+/).filter(Boolean);
        const rawInitials = nameParts.length >= 2
            ? `${nameParts[0][0]}${nameParts[nameParts.length - 1][0]}`
            : (String(rawUserName).trim().slice(0, 2) || 'US');
        const userName = escapeHtml(rawUserName);
        const userEmail = escapeHtml(rawUserEmail);
        const userRole = escapeHtml(userRoleStr);
        const userInitials = escapeHtml(rawInitials.toUpperCase());

        const menuItems = isRestrictedMode ? [
            { id: 'painel-manutentor', label: 'Acompanhamento', icon: 'dashboard', href: 'Painel-Manutentor.html' },
            { id: 'auditoria', label: 'Auditoria', icon: 'fact_check', href: 'Auditoria.html' },
            { id: 'mapa', label: 'Mapa de OS', icon: 'map', href: 'Mapa.html' },
            { id: 'medicao', label: 'Medição & Materiais', icon: 'price_check', href: 'Medicao.html' },
            { id: 'sair', label: 'Sair', icon: 'logout', href: 'javascript:if(window.AuthGuard)window.AuthGuard.logout();else window.location.href="Login.html";', mtAuto: true }
        ] : [
            { id: 'painel', label: 'Acompanhamento', icon: 'dashboard', href: 'Painel.html' },
            { id: 'auditoria', label: 'Auditoria', icon: 'fact_check', href: 'Auditoria.html' },
            { id: 'mapa', label: 'Mapa de OS', icon: 'map', href: 'Mapa.html' },
            { id: 'relatorios', label: 'Relatórios', icon: 'bar_chart', href: 'Relatorio.html' },
            { id: 'medicao', label: 'Medição & Descontos', icon: 'price_check', href: 'Medicao.html' },
            { id: 'fotos', label: 'Banco de Fotos', icon: 'photo_library', href: 'Fotos.html' },
            { id: 'plaquetas', label: 'Plaquetas', icon: 'pin_drop', href: 'Controle-Plaquetas.html' },
            { id: 'configuracoes', label: 'Configurações', icon: 'settings', href: 'Configuracoes.html', mtAuto: true },
            { id: 'sair', label: 'Sair', icon: 'logout', href: 'javascript:if(window.AuthGuard)window.AuthGuard.logout();else window.location.href="Login.html";' }
        ];

        const topButtonHtml = isRestrictedMode ? `
    <button id="btn-finalizar-os" onclick="window.closeMobileSidebar(); window.abrirModalFinalizarOS()" class="mx-container-padding sidebar-px mb-8 bg-emerald-600 text-white font-label-md text-label-md py-2 px-4 rounded-lg hover:bg-emerald-700 transition-all duration-200 flex items-center justify-center gap-2 active:scale-95 overflow-hidden whitespace-nowrap shadow-sm hover:shadow-md cursor-pointer" title="Finalizar Ordem de Serviço">
        <span class="material-symbols-outlined flex-shrink-0" style='font-variation-settings: "FILL" 1;'>task_alt</span>
        <span class="sidebar-text transition-opacity duration-300">Finalizar Ordem de Serviço</span>
    </button>` : `
    <button id="btn-nova-os" onclick="window.closeMobileSidebar(); window.abrirModalNovaOS()" class="mx-container-padding sidebar-px mb-8 bg-secondary text-on-secondary font-label-md text-label-md py-2 px-4 rounded-lg hover:bg-secondary-container hover:text-on-secondary-container transition-all duration-200 flex items-center justify-center gap-2 active:scale-95 overflow-hidden whitespace-nowrap shadow-sm hover:shadow-md cursor-pointer">
        <span class="material-symbols-outlined flex-shrink-0" style='font-variation-settings: "FILL" 1;'>add</span>
        <span class="sidebar-text transition-opacity duration-300">Nova Ordem de Serviço</span>
    </button>`;

        const navLinksHtml = menuItems.map((item, idx) => {
            const isActive = item.id === activePage || 
                             (activePage.includes('relat') && item.id === 'relatorios') ||
                             (activePage === 'painel' && item.id === 'painel-manutentor') || 
                             (activePage === 'painel-manutentor' && item.id === 'painel-manutentor');
            const activeClasses = 'text-secondary font-bold border-r-4 border-secondary bg-surface-container-high';
            const inactiveClasses = 'text-on-surface-variant hover:bg-surface-container-low';
            const extraClasses = item.mtAuto ? 'border-t border-outline-variant/50 pt-2 lg:border-t-0 lg:pt-0 mt-auto' : '';
            
            // Anexar o parâmetro de estado do menu aos links que navegam para arquivos HTML
            const linkHref = (item.href && item.href !== '#') ? `${item.href}${stateQuery}` : '#';

            const sectionLabel = idx === 0
                ? `<li class="lg:hidden px-4 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant/75">Operação</li>`
                : (!isRestrictedMode && item.id === 'relatorios'
                    ? `<li class="lg:hidden px-4 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant/75">Gestão</li>`
                    : '');

            return `${sectionLabel}
        <li class="${extraClasses}">
            <a href="${linkHref}" onclick="window.closeMobileSidebar()" class="flex items-center gap-3 px-container-padding sidebar-px py-3 min-h-[44px] ${isActive ? activeClasses : inactiveClasses} transition-colors duration-200 font-body-md text-body-md overflow-hidden whitespace-nowrap active:scale-95">
                <span class="material-symbols-outlined flex-shrink-0">${item.icon}</span>
                <span class="sidebar-text transition-opacity duration-300">${item.label}</span>
            </a>
        </li>`;
        }).join('');

        const getBottomLinkClasses = (navId) => {
            const isBottomActive = navId === activePage ||
                (activePage === 'painel' && navId === 'painel-manutentor') ||
                (activePage === 'painel-manutentor' && navId === 'painel-manutentor');
            return {
                isActive: isBottomActive,
                cls: 'relative flex flex-col items-center justify-center gap-0.5 h-full min-h-[44px] transition-colors',
                aria: isBottomActive ? ' aria-current="page"' : ''
            };
        };

        const renderNavTabContent = (icon, label, isActive) => `
            <span data-nav-indicator="true" class="absolute top-0 inset-x-3 h-[2px] rounded-b-full transition-colors ${isActive ? 'bg-secondary' : 'bg-transparent'}"></span>
            <span data-nav-icon="true" class="material-symbols-outlined text-[21px] leading-none transition-colors ${isActive ? 'icon-active text-secondary' : 'icon-default text-on-surface-variant'}" aria-hidden="true">${icon}</span>
            <span data-nav-label="true" class="text-[10px] leading-none truncate max-w-full ${isActive ? 'font-semibold text-secondary' : 'font-medium text-on-surface-variant'}">${label}</span>`;

        const bottomNavItemsHtml = isRestrictedMode ? (() => {
            const pState = getBottomLinkClasses('painel-manutentor');
            const mState = getBottomLinkClasses('mapa');
            const medState = getBottomLinkClasses('medicao');
            return `
        <a href="Painel-Manutentor.html${stateQuery}" data-nav-id="painel-manutentor" class="${pState.cls}"${pState.aria}>
            ${renderNavTabContent('dashboard', 'Painel', pState.isActive)}
        </a>
        <a href="Mapa.html${stateQuery}" data-nav-id="mapa" class="${mState.cls}"${mState.aria}>
            ${renderNavTabContent('map', 'Mapa', mState.isActive)}
        </a>
        <button type="button" onclick="window.closeMobileSidebar(); window.abrirModalFinalizarOS()" class="flex flex-col items-center justify-center gap-0.5 h-full min-h-[44px] cursor-pointer active:opacity-80 transition-opacity" aria-label="Finalizar OS">
            <span class="w-11 h-8 rounded-lg bg-success text-on-success shadow-xs flex items-center justify-center">
                <span class="material-symbols-outlined text-[20px] icon-active" aria-hidden="true">task_alt</span>
            </span>
            <span class="text-[10px] font-semibold text-success leading-none">Finalizar</span>
        </button>
        <a href="Medicao.html${stateQuery}" data-nav-id="medicao" class="${medState.cls}"${medState.aria}>
            ${renderNavTabContent('price_check', 'Medição', medState.isActive)}
        </a>
        <button type="button" onclick="window.openMobileSidebar()" class="relative flex flex-col items-center justify-center gap-0.5 h-full min-h-[44px] transition-colors cursor-pointer" aria-label="Abrir Menu">
            ${renderNavTabContent('menu', 'Menu', false)}
        </button>`;
        })() : (() => {
            const pState = getBottomLinkClasses('painel');
            const mState = getBottomLinkClasses('mapa');
            const aState = getBottomLinkClasses('auditoria');
            return `
        <a href="Painel.html${stateQuery}" data-nav-id="painel" class="${pState.cls}"${pState.aria}>
            ${renderNavTabContent('dashboard', 'Painel', pState.isActive)}
        </a>
        <a href="Mapa.html${stateQuery}" data-nav-id="mapa" class="${mState.cls}"${mState.aria}>
            ${renderNavTabContent('map', 'Mapa', mState.isActive)}
        </a>
        <button type="button" onclick="window.closeMobileSidebar(); window.abrirModalNovaOS()" class="flex flex-col items-center justify-center gap-0.5 h-full min-h-[44px] cursor-pointer active:opacity-80 transition-opacity" aria-label="Nova OS">
            <span class="w-11 h-8 rounded-lg bg-secondary text-on-secondary shadow-xs flex items-center justify-center">
                <span class="material-symbols-outlined text-[20px] icon-active" aria-hidden="true">add</span>
            </span>
            <span class="text-[10px] font-semibold text-secondary leading-none">Nova OS</span>
        </button>
        <a href="Auditoria.html${stateQuery}" data-nav-id="auditoria" class="${aState.cls}"${aState.aria}>
            ${renderNavTabContent('fact_check', 'Auditoria', aState.isActive)}
        </a>
        <button type="button" onclick="window.openMobileSidebar()" class="relative flex flex-col items-center justify-center gap-0.5 h-full min-h-[44px] transition-colors cursor-pointer" aria-label="Abrir Menu">
            ${renderNavTabContent('menu', 'Menu', false)}
        </button>`;
        })();

        this.innerHTML = `
<div id="sidebar-mobile-backdrop" data-modal-ignore="true" onclick="window.closeMobileSidebar()" class="fixed inset-0 z-[55] bg-slate-900/50 backdrop-blur-sm hidden lg:hidden transition-opacity duration-200"></div>
<nav class="bg-surface-container-lowest/80 backdrop-blur-sm dark:bg-surface-container-lowest/80 w-[260px] h-screen fixed left-0 top-0 border-r border-outline-variant dark:border-outline flex flex-col pt-6 pb-6 z-20 transition-all duration-300" id="sidebar">
    <div class="flex lg:hidden items-center justify-between gap-2.5 px-4 pb-3.5 mb-3 border-b border-outline-variant/60">
        <div class="w-10 h-10 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant font-bold text-sm flex items-center justify-center shrink-0">${userInitials}</div>
        <div class="min-w-0 flex-1">
            <p class="text-sm font-bold text-on-surface truncate">${userName}</p>
            ${userEmail ? `<p class="text-[11px] text-on-surface-variant truncate">${userEmail}</p>` : ''}
            <span class="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-secondary-fixed text-on-secondary-fixed-variant uppercase tracking-wider">${userRole}</span>
        </div>
        <button type="button" onclick="window.closeMobileSidebar()" class="min-w-[40px] min-h-[40px] p-1.5 flex items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-low shrink-0 cursor-pointer" title="Fechar Menu" aria-label="Fechar Menu">
            <span class="material-symbols-outlined text-[22px]">close</span>
        </button>
    </div>
    <div class="hidden lg:flex px-container-padding sidebar-px mb-6 justify-between items-center h-10">
        <h1 class="font-headline-sm text-headline-sm font-bold text-primary dark:text-primary-fixed sidebar-text whitespace-nowrap overflow-hidden transition-opacity duration-300">Araraquara</h1>
        <button class="text-on-surface-variant hover:bg-surface-container-low p-1.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full transition-all flex-shrink-0 active:scale-90 cursor-pointer" onclick="window.toggleSidebar()" title="Alternar Menu">
            <span class="material-symbols-outlined text-[24px] hidden lg:inline">menu</span>
            <span class="material-symbols-outlined text-[24px] lg:hidden">close</span>
        </button>
    </div>
    
    ${topButtonHtml}
    
    <ul class="flex-1 flex flex-col gap-1 overflow-y-auto">
        ${navLinksHtml}
    </ul>
</nav>
<nav id="mobile-bottom-nav" data-modal-ignore="true" aria-label="Navegação Mobile" class="mobile-bottom-nav fixed bottom-0 inset-x-0 z-30 md:hidden bg-surface-container-lowest/95 backdrop-blur-md border-t border-outline-variant/80 shadow-lg">
    <div data-mobile-grid-ok="true" class="grid grid-cols-5 items-center h-[56px] px-1">
        ${bottomNavItemsHtml}
    </div>
</nav>`;
    }
}

window.openMobileSidebar = function() {
    if (document.body) {
        document.body.classList.add('sidebar-mobile-open');
    }
    const backdrop = document.getElementById('sidebar-mobile-backdrop');
    if (backdrop) {
        backdrop.classList.remove('hidden');
    }
    if (document.documentElement) {
        document.documentElement.classList.add('modal-open-lock');
    }
};

window.closeMobileSidebar = function() {
    if (document.body) {
        document.body.classList.remove('sidebar-mobile-open');
    }
    const backdrop = document.getElementById('sidebar-mobile-backdrop');
    if (backdrop) {
        backdrop.classList.add('hidden');
    }
    const hasOpenModal = Boolean(
        window.ModalStackManager &&
        typeof window.ModalStackManager.getStack === 'function' &&
        window.ModalStackManager.getStack().length > 0
    );
    if (!hasOpenModal && document.documentElement) {
        document.documentElement.classList.remove('modal-open-lock');
    }
};

// Função global para alternar e salvar o estado do menu
window.toggleSidebar = function() {
    if (window.innerWidth < 1024) {
        if (document.body.classList.contains('sidebar-mobile-open')) {
            window.closeMobileSidebar();
        } else {
            window.openMobileSidebar();
        }
        return;
    }

    document.body.classList.toggle('sidebar-collapsed');
    const isCollapsed = document.body.classList.contains('sidebar-collapsed');
    
    try {
        localStorage.setItem('sidebar-collapsed', isCollapsed);
        sessionStorage.setItem('sidebar-collapsed', isCollapsed);
    } catch (e) {}

    // Atualizar os Hrefs dos links em tempo real ao alternar o menu
    const stateQuery = isCollapsed ? '?sidebar=collapsed' : '?sidebar=expanded';
    document.querySelectorAll('#sidebar a[href], #mobile-bottom-nav a[href]').forEach(a => {
        const href = a.getAttribute('href');
        if (href && href !== '#' && !href.startsWith('javascript:')) {
            const cleanHref = href.split('?')[0];
            a.setAttribute('href', `${cleanHref}${stateQuery}`);
        }
    });
};

// =========================================================================
// GESTÃO GLOBAL DO MODAL DE NOVA / EDIÇÃO / FINALIZAÇÃO DE OS
// =========================================================================
function garantirModalNovaOSNoDOM() {
    if (document.getElementById('modal-abertura-os')) return;

    const modalContainer = document.createElement('div');
    modalContainer.id = 'modal-abertura-os';
    modalContainer.className = 'modal-mobile-fullscreen fixed inset-0 z-[70000] hidden flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-md transition-opacity duration-300';
    modalContainer.innerHTML = `
        <div id="modal-abertura-os-box" class="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl shadow-2xl max-w-3xl w-full h-[92vh] max-h-[850px] overflow-hidden flex flex-col text-on-surface transform transition-all duration-300 scale-95 opacity-0">
            <div class="flex items-center justify-between gap-2 px-3 sm:px-6 py-3 sm:py-4 border-b border-outline-variant/60 bg-surface-container-low/50 flex-shrink-0">
                <div class="flex items-center gap-3 min-w-0">
                    <div class="w-10 h-10 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center flex-shrink-0">
                        <span class="material-symbols-outlined text-[22px]">add_task</span>
                    </div>
                    <div class="min-w-0">
                        <h3 class="font-headline-sm text-headline-sm font-bold text-on-surface truncate">Nova Ordem de Serviço</h3>
                        <p class="font-label-sm text-label-sm text-on-surface-variant truncate">Abertura e registro de novo chamado</p>
                    </div>
                </div>
                <button onclick="window.closeNovaOSModal()" class="text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high p-1.5 min-w-[40px] min-h-[40px] rounded-full transition-colors cursor-pointer flex items-center justify-center shrink-0" title="Fechar Modal">
                    <span class="material-symbols-outlined text-[22px]">close</span>
                </button>
            </div>
            <div class="flex-1 min-h-0 w-full h-full bg-background relative overflow-y-auto">
                <iframe id="iframe-abertura-os" src="Abrir.html" class="w-full h-full border-0"></iframe>
            </div>
        </div>
    `;
    document.body.appendChild(modalContainer);
}

function garantirModalFinalizarOSNoDOM() {
    if (document.getElementById('modal-finalizar-os')) return;

    const modalContainer = document.createElement('div');
    modalContainer.id = 'modal-finalizar-os';
    modalContainer.className = 'modal-mobile-fullscreen fixed inset-0 z-[70000] hidden flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-md transition-opacity duration-300';
    modalContainer.innerHTML = `
        <div id="modal-finalizar-os-box" class="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl shadow-2xl max-w-4xl w-full h-[92vh] max-h-[880px] overflow-hidden flex flex-col text-on-surface transform transition-all duration-300 scale-95 opacity-0">
            <div class="flex items-center justify-between gap-2 px-3 sm:px-6 py-3 sm:py-4 border-b border-outline-variant/60 bg-surface-container-low/50 flex-shrink-0">
                <div class="flex items-center gap-3 min-w-0">
                    <div class="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center flex-shrink-0">
                        <span class="material-symbols-outlined text-[22px]">task_alt</span>
                    </div>
                    <div class="min-w-0">
                        <h3 class="font-headline-sm text-headline-sm font-bold text-on-surface truncate">Finalizar Ordem de Serviço</h3>
                        <p class="font-label-sm text-label-sm text-on-surface-variant truncate">Preenchimento de formulário de conclusão, fotos e materiais</p>
                    </div>
                </div>
                <button onclick="window.closeFinalizarOSModal()" class="text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high p-1.5 min-w-[40px] min-h-[40px] rounded-full transition-colors cursor-pointer flex items-center justify-center shrink-0" title="Fechar Modal">
                    <span class="material-symbols-outlined text-[22px]">close</span>
                </button>
            </div>
            <div class="flex-1 min-h-0 w-full h-full bg-background relative overflow-y-auto">
                <iframe id="iframe-finalizar-os" src="about:blank" class="w-full h-full border-0"></iframe>
            </div>
        </div>
    `;
    document.body.appendChild(modalContainer);
}

window.abrirModalNovaOS = function(dadosLoc) {
    garantirModalNovaOSNoDOM();
    const modal = document.getElementById('modal-abertura-os');
    const modalBox = document.getElementById('modal-abertura-os-box');
    const iframe = document.getElementById('iframe-abertura-os');
    if (!modal || !modalBox) return;

    try { sessionStorage.removeItem('os_para_edicao'); } catch(e) {}

    if (dadosLoc && (dadosLoc.lat || dadosLoc.lng)) {
        try { sessionStorage.setItem('os_pre_fill_data', JSON.stringify(dadosLoc)); } catch(e) {}
    } else {
        try { sessionStorage.removeItem('os_pre_fill_data'); } catch(e) {}
    }

    if (iframe) {
        if (iframe.contentWindow && typeof iframe.contentWindow.carregarModoEdicaoOuReset === 'function') {
            iframe.contentWindow.carregarModoEdicaoOuReset();
            if (dadosLoc && (dadosLoc.lat || dadosLoc.lng) && typeof iframe.contentWindow.prePreencherCoordenadas === 'function') {
                iframe.contentWindow.prePreencherCoordenadas(dadosLoc.lat, dadosLoc.lng, dadosLoc.endereco);
            }
        } else if (!iframe.src || iframe.src === 'about:blank' || !iframe.src.includes('Abrir.html')) {
            iframe.src = 'Abrir.html';
        }
    }

    modal.classList.remove('hidden');
    setTimeout(() => {
        modalBox.classList.remove('scale-95', 'opacity-0');
        modalBox.classList.add('scale-100', 'opacity-100');
    }, 10);
};

window.abrirModalEditarOS = function(osRecord) {
    garantirModalNovaOSNoDOM();
    const modal = document.getElementById('modal-abertura-os');
    const modalBox = document.getElementById('modal-abertura-os-box');
    const iframe = document.getElementById('iframe-abertura-os');
    if (!modal || !modalBox || !iframe || !osRecord) return;

    try {
        sessionStorage.setItem('os_para_edicao', JSON.stringify(osRecord));
    } catch(e) {
        console.warn('⚠️ Erro ao gravar os_para_edicao no sessionStorage:', e);
    }

    if (iframe.contentWindow && typeof iframe.contentWindow.carregarModoEdicaoOuReset === 'function') {
        iframe.contentWindow.carregarModoEdicaoOuReset();
    } else {
        iframe.src = 'Abrir.html';
    }

    modal.classList.remove('hidden');
    setTimeout(() => {
        modalBox.classList.remove('scale-95', 'opacity-0');
        modalBox.classList.add('scale-100', 'opacity-100');
    }, 10);
};

window.closeNovaOSModal = function() {
    const modal = document.getElementById('modal-abertura-os');
    const modalBox = document.getElementById('modal-abertura-os-box');
    if (!modal || !modalBox) return;

    modalBox.classList.remove('scale-100', 'opacity-100');
    modalBox.classList.add('scale-95', 'opacity-0');

    setTimeout(() => {
        modal.classList.add('hidden');
        try { sessionStorage.removeItem('os_para_edicao'); } catch(e) {}
    }, 200);
};

window.abrirModalFinalizarOS = function(osRecord) {
    garantirModalFinalizarOSNoDOM();
    const modal = document.getElementById('modal-finalizar-os');
    const modalBox = document.getElementById('modal-finalizar-os-box');
    const iframe = document.getElementById('iframe-finalizar-os');
    if (!modal || !modalBox || !iframe) return;

    const record = (typeof osRecord === 'object' && osRecord !== null) ? osRecord : { protocolo: osRecord };

    try {
        sessionStorage.setItem('os_para_finalizar', JSON.stringify(record));
    } catch(e) {
        console.warn('⚠️ Erro ao gravar os_para_finalizar no sessionStorage:', e);
    }

    const prot = record.protocolo || '';
    const targetSrc = `Finalizar.html?protocolo=${encodeURIComponent(prot)}&t=${Date.now()}`;

    if (iframe.contentWindow && typeof iframe.contentWindow.carregarOSParaFinalizar === 'function') {
        iframe.contentWindow.carregarOSParaFinalizar(record);
    } else {
        iframe.src = targetSrc;
    }

    modal.classList.remove('hidden');
    setTimeout(() => {
        modalBox.classList.remove('scale-95', 'opacity-0');
        modalBox.classList.add('scale-100', 'opacity-100');
    }, 10);
};

window.closeFinalizarOSModal = function() {
    const modal = document.getElementById('modal-finalizar-os');
    const modalBox = document.getElementById('modal-finalizar-os-box');
    if (!modal || !modalBox) return;

    modalBox.classList.remove('scale-100', 'opacity-100');
    modalBox.classList.add('scale-95', 'opacity-0');

    setTimeout(() => {
        modal.classList.add('hidden');
        try { sessionStorage.removeItem('os_para_finalizar'); } catch(e) {}
    }, 200);

    // Se estiver no Painel ou Auditoria, assegura atualização com forceRefresh
    try {
        if (window.osController && typeof window.osController.loadData === 'function') {
            window.osController.loadData(true);
        }
    } catch(e) {}
};

// Helper central de atualização instantânea ao receber eventos de OS
function sincronizarDadosOSLocais(action, protocolo) {
    console.log('⚡ [Sincronização OS Automática] Evento recebido:', action, protocolo);
    try {
        sessionStorage.removeItem('chamados_repo_cache_v1');
        sessionStorage.removeItem('chamados_repo_meta_v1');
        sessionStorage.removeItem('chamados_repo_cache_v2');
        sessionStorage.removeItem('chamados_repo_meta_v2');
        sessionStorage.removeItem('auditoria_repo_cache_v1');
        sessionStorage.removeItem('auditoria_repo_meta_v1');
        localStorage.removeItem('os_cached_chamados');
    } catch(e) {}

    if (window.osController && typeof window.osController.loadData === 'function') {
        window.osController.loadData(true);
    } else if (typeof window.carregarChamados === 'function') {
        window.carregarChamados();
    } else if (typeof window.carregarDadosAuditoria === 'function') {
        window.carregarDadosAuditoria();
    } else if (typeof window.applyCombinedFilters === 'function') {
        window.applyCombinedFilters();
    }

    if (typeof window.carregarMapaOSsAbertas === 'function') {
        window.carregarMapaOSsAbertas(true);
    }
}

// 1. Escuta BroadcastChannel entre abas (comunicação instantânea sem egress)
try {
    if (typeof BroadcastChannel !== 'undefined') {
        const osBroadcastChannel = new BroadcastChannel('sistema_os_sync');
        osBroadcastChannel.onmessage = (event) => {
            if (event.data && (event.data.action === 'OS_CRIADA_SILENCIOSO' || event.data.action === 'OS_CONCLUIDA_SILENCIOSO' || event.data.action === 'OS_CRIADA_SUCESSO' || event.data.action === 'OS_CONCLUIDA_SUCESSO')) {
                sincronizarDadosOSLocais(event.data.action, event.data.protocolo);
            }
        };
    }
} catch(eBC) {}

// 2. Escuta evento Storage do localStorage (fallback entre abas/navegadores)
window.addEventListener('storage', (event) => {
    if (event.key === 'sistema_os_ultimo_evento' && event.newValue) {
        try {
            const evData = JSON.parse(event.newValue);
            if (evData && evData.action) {
                sincronizarDadosOSLocais(evData.action, evData.protocolo);
            }
        } catch(e) {}
    }
});

// 3. Escuta mensagens globais dos iframes (Abrir.html e Finalizar.html)
window.addEventListener('message', (event) => {
    if (event.data) {
        if (event.data.action === 'FECHAR_MODAL_ABERTURA') {
            if (typeof window.closeNovaOSModal === 'function') window.closeNovaOSModal();
        } else if (event.data.action === 'FECHAR_MODAL_FINALIZAR') {
            if (typeof window.closeFinalizarOSModal === 'function') window.closeFinalizarOSModal();
        } else if (event.data.action === 'OS_CRIADA_SILENCIOSO' || event.data.action === 'OS_CONCLUIDA_SILENCIOSO') {
            sincronizarDadosOSLocais(event.data.action, event.data.protocolo);
        } else if (
            event.data.action === 'OS_CRIADA_SUCESSO' ||
            event.data.action === 'OS_CONCLUIDA_SUCESSO' ||
            event.data.action === 'OS_EDITADA_SUCESSO' ||
            event.data.action === 'OS_CANCELADA_SUCESSO'
        ) {
            if (typeof window.closeNovaOSModal === 'function') window.closeNovaOSModal();
            if (typeof window.closeFinalizarOSModal === 'function') window.closeFinalizarOSModal();
            sincronizarDadosOSLocais(event.data.action, event.data.protocolo);
        }
    }
});

customElements.define('app-sidebar', AppSidebar);

// =========================================================================
// SISTEMA DE NAVEGAÇÃO SPA (SEM RECARREGAMENTO COMPLETO DE PÁGINA)
// =========================================================================

function loadScriptIfNeeded(src) {
    if (!src) return Promise.resolve();
    const cleanSrc = src.replace(/^\.\//, '').split('?')[0];

    let expectedGlobal = null;
    if (cleanSrc.includes('ChamadoModel')) expectedGlobal = 'ChamadoModel';
    else if (cleanSrc.includes('ChamadosRepository')) expectedGlobal = 'ChamadosRepository';
    else if (cleanSrc.includes('ChamadosService')) expectedGlobal = 'ChamadosService';
    else if (cleanSrc.includes('LogsRepository')) expectedGlobal = 'LogsRepository';
    else if (cleanSrc.includes('OSController')) expectedGlobal = 'OSController';
    else if (cleanSrc.includes('RelatorioController')) expectedGlobal = 'RelatorioController';
    else if (cleanSrc.includes('FotosController')) expectedGlobal = 'FotosController';

    const existingScript = Array.from(document.querySelectorAll('script')).find(s => {
        const sSrc = s.getAttribute('src');
        if (!sSrc) return false;
        const cleanSSrc = sSrc.replace(/^\.\//, '').split('?')[0];
        return cleanSSrc === cleanSrc || cleanSSrc.endsWith(cleanSrc);
    });

    if (existingScript) {
        if (!expectedGlobal || (typeof window !== 'undefined' && window[expectedGlobal])) {
            return Promise.resolve();
        }
    }

    return new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = () => resolve();
        script.onerror = () => resolve();
        document.head.appendChild(script);
    });
}

function updateSidebarActiveState(targetUrl) {
    const sidebar = document.querySelector('app-sidebar');
    if (!sidebar) return;

    const lower = targetUrl.split('?')[0].toLowerCase();
    let activeId = 'painel';
    if (lower.includes('manutentor')) activeId = 'painel-manutentor';
    else if (lower.includes('auditoria')) activeId = 'auditoria';
    else if (lower.includes('foto')) activeId = 'fotos';
    else if (lower.includes('plaqueta')) activeId = 'plaquetas';
    else if (lower.includes('mapa')) activeId = 'mapa';
    else if (lower.includes('relat')) activeId = 'relatorios';
    else if (lower.includes('medicao')) activeId = 'medicao';
    else if (lower.includes('config')) activeId = 'configuracoes';

    sidebar.setAttribute('active', activeId);

    const links = sidebar.querySelectorAll('#sidebar a[href]');
    const activeClasses = ['text-secondary', 'font-bold', 'border-r-4', 'border-secondary', 'bg-surface-container-high'];
    const inactiveClasses = ['text-on-surface-variant', 'hover:bg-surface-container-low'];

    links.forEach(a => {
        const href = a.getAttribute('href') || '';
        const linkClean = href.split('?')[0].toLowerCase();
        const isThisActive = linkClean === lower || 
                             (activeId === 'medicao' && linkClean.includes('medicao')) ||
                             (activeId === 'relatorios' && linkClean.includes('relat')) ||
                             (activeId === 'painel' && linkClean.includes('painel') && !linkClean.includes('manutentor')) ||
                             (activeId === 'painel-manutentor' && linkClean.includes('manutentor'));

        if (isThisActive) {
            inactiveClasses.forEach(c => a.classList.remove(c));
            activeClasses.forEach(c => a.classList.add(c));
        } else {
            activeClasses.forEach(c => a.classList.remove(c));
            inactiveClasses.forEach(c => a.classList.add(c));
        }
    });

    const bottomLinks = sidebar.querySelectorAll('#mobile-bottom-nav a[data-nav-id]');
    bottomLinks.forEach(a => {
        const navId = a.getAttribute('data-nav-id');
        const isBottomActive = navId === activeId || (activeId === 'painel' && navId === 'painel-manutentor');
        const indicator = a.querySelector('[data-nav-indicator]');
        const icon = a.querySelector('[data-nav-icon]');
        const label = a.querySelector('[data-nav-label]');
        if (isBottomActive) {
            a.setAttribute('aria-current', 'page');
            if (indicator) {
                indicator.classList.remove('bg-transparent');
                indicator.classList.add('bg-secondary');
            }
            if (icon) {
                icon.classList.remove('icon-default', 'text-on-surface-variant');
                icon.classList.add('icon-active', 'text-secondary');
            }
            if (label) {
                label.classList.remove('font-medium', 'text-on-surface-variant');
                label.classList.add('font-semibold', 'text-secondary');
            }
        } else {
            a.removeAttribute('aria-current');
            if (indicator) {
                indicator.classList.remove('bg-secondary');
                indicator.classList.add('bg-transparent');
            }
            if (icon) {
                icon.classList.remove('icon-active', 'text-secondary');
                icon.classList.add('icon-default', 'text-on-surface-variant');
            }
            if (label) {
                label.classList.remove('font-semibold', 'text-secondary');
                label.classList.add('font-medium', 'text-on-surface-variant');
            }
        }
    });
}

function syncStylesFromDoc(doc) {
    if (!doc || !doc.head) return;

    // 1. Sincroniza links de folhas de estilo externas (ex: mapbox-gl.css)
    const links = doc.head.querySelectorAll('link[rel="stylesheet"]');
    links.forEach(link => {
        const href = link.getAttribute('href');
        if (href) {
            const exists = Array.from(document.head.querySelectorAll('link[rel="stylesheet"]')).some(l => l.getAttribute('href') === href);
            if (!exists) {
                const newLink = document.createElement('link');
                newLink.rel = 'stylesheet';
                newLink.href = href;
                document.head.appendChild(newLink);
            }
        }
    });

    // 2. Sincroniza blocos <style> específicos da página ativa, substituindo os anteriores para evitar vazamento (style leak)
    const docStyles = Array.from(doc.head.querySelectorAll('style')).filter(s => {
        const id = (s.id || '').toLowerCase();
        return !id.includes('tailwind');
    });

    if (docStyles.length > 0) {
        // Remove estilos de página anteriores injetados pelo SPA ou do documento original que não sejam Tailwind
        const currentStyles = Array.from(document.head.querySelectorAll('style')).filter(s => {
            const id = (s.id || '').toLowerCase();
            return !id.includes('tailwind') && (s.hasAttribute('data-spa-page-style') || !s.id);
        });
        currentStyles.forEach(s => s.remove());

        // Adiciona os estilos específicos da página alvo marcados para gerenciamento limpo
        docStyles.forEach(style => {
            const cssText = style.textContent;
            if (cssText && cssText.trim()) {
                const newStyle = document.createElement('style');
                newStyle.setAttribute('data-spa-page-style', 'true');
                newStyle.textContent = cssText;
                document.head.appendChild(newStyle);
            }
        });
    }
}

function reinitPageControllers(targetUrl) {
    const page = targetUrl.split('?')[0].toLowerCase();

    if (page.includes('medicao')) {
        const Controller = window.MedicaoController || (typeof MedicaoController !== 'undefined' ? MedicaoController : null);
        if (Controller) {
            window.medicaoController = new Controller();
            window.medicaoController.init();
        } else {
            console.warn('⚠️ [SPA] MedicaoController não disponível para inicialização.');
        }
    } else if (page.includes('painel') && !page.includes('manutentor')) {
        const Controller = window.OSController || (typeof OSController !== 'undefined' ? OSController : null);
        if (Controller) {
            window.osController = new Controller();
            window.osController.init();
        } else {
            console.warn('⚠️ [SPA] OSController não disponível para inicialização.');
        }
        if (typeof window.initPainelTableResizer === 'function') {
            window.initPainelTableResizer();
        }
    } else if (page.includes('manutentor')) {
        const Controller = window.OSController || (typeof OSController !== 'undefined' ? OSController : null);
        if (Controller) {
            window.osController = new Controller();
            window.osController.init();
        } else {
            console.warn('⚠️ [SPA] OSController não disponível para inicialização.');
        }
        if (typeof window.initPainelManutentorTableResizer === 'function') {
            window.initPainelManutentorTableResizer();
        }
    } else if (page.includes('auditoria')) {
        const Controller = window.OSController || (typeof OSController !== 'undefined' ? OSController : null);
        if (Controller) {
            window.osController = new Controller();
            window.osController.init();
        } else {
            console.warn('⚠️ [SPA] OSController não disponível para inicialização.');
        }
        if (typeof window.initAuditoriaTablesResizers === 'function') {
            window.initAuditoriaTablesResizers();
        }
    } else if (page.includes('mapa')) {
        window.mapOSsInstance = null;
        if (!window.chamadosService && typeof window.ChamadosService === 'function') {
            window.chamadosService = new window.ChamadosService();
        }
        if (typeof window.carregarMapaOSsAbertas === 'function') {
            window.carregarMapaOSsAbertas(true);
        }
    } else if (page.includes('relat')) {
        const Controller = window.RelatorioController || (typeof RelatorioController !== 'undefined' ? RelatorioController : null);
        if (Controller) {
            window.relatorioController = new Controller();
            window.relatorioController.init();
        } else {
            console.warn('⚠️ [SPA] RelatorioController não disponível para inicialização.');
        }
    } else if (page.includes('foto')) {
        const Controller = window.FotosController || (typeof FotosController !== 'undefined' ? FotosController : null);
        if (Controller) {
            window.fotosController = new Controller();
            window.fotosController.init();
        } else {
            console.warn('⚠️ [SPA] FotosController não disponível para inicialização.');
        }
    } else if (page.includes('plaqueta')) {
        if (typeof window.initControlePlaquetas === 'function') {
            window.initControlePlaquetas();
        } else {
            console.warn('⚠️ [SPA] initControlePlaquetas não disponível para inicialização.');
        }
    }
}

window.navigateSPA = async function(targetUrl, pushState = true) {
    if (typeof window.closeMobileSidebar === 'function') {
        window.closeMobileSidebar();
    }
    if (window.MobileTableCards && typeof window.MobileTableCards.closeDropdownBackdrop === 'function') {
        window.MobileTableCards.closeDropdownBackdrop();
    }

    if (window.AuthGuard) {
        const authData = await window.AuthGuard.requireAuth(targetUrl);
        if (!authData) return;
    }

    const cleanTargetUrl = targetUrl.split('?')[0];
    const currentCleanUrl = window.location.pathname.split('/').pop() || 'Painel.html';

    // Evita refetch se já estiver na mesma página com exatamente a mesma querystring
    if (cleanTargetUrl === currentCleanUrl && targetUrl === (window.location.pathname.split('/').pop() + window.location.search)) {
        return;
    }

    try {
        const mainContent = document.getElementById('main-content');
        if (mainContent) {
            mainContent.style.opacity = '0.4';
            mainContent.style.transition = 'opacity 0.15s ease';
        }

        const fetchUrl = targetUrl + (targetUrl.includes('?') ? '&' : '?') + '_ts=' + Date.now();
        const res = await fetch(fetchUrl, { cache: 'no-cache' });
        if (!res.ok) {
            window.location.href = targetUrl;
            return;
        }

        const htmlText = await res.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlText, 'text/html');

        if (doc.title) {
            document.title = doc.title;
        }

        // Sincroniza estilos (<style> e <link rel="stylesheet">) do documento alvo no document.head
        syncStylesFromDoc(doc);

        // Carrega scripts do head do novo documento que ainda não foram carregados
        const scripts = Array.from(doc.querySelectorAll('script[src]'));
        for (const s of scripts) {
            const src = s.getAttribute('src');
            if (src && !src.includes('tailwindcss') && !src.includes('three') && !src.includes('sidebar.js') && !src.includes('header.js')) {
                await loadScriptIfNeeded(src);
            }
        }

        // Atualizar Header se existir
        const newAppHeader = doc.querySelector('app-header');
        const currentAppHeader = document.querySelector('app-header');
        if (newAppHeader && currentAppHeader) {
            currentAppHeader.outerHTML = newAppHeader.outerHTML;
        } else {
            const newHeader = doc.getElementById('top-header');
            const currentHeader = document.getElementById('top-header');
            if (newHeader && currentHeader) {
                currentHeader.innerHTML = newHeader.innerHTML;
                currentHeader.className = newHeader.className;
            }
        }

        // Sincronizar classes do Body preservando o estado colapsado do menu
        if (doc.body && doc.body.className) {
            const isCollapsed = document.body.classList.contains('sidebar-collapsed');
            document.body.className = doc.body.className;
            if (isCollapsed) {
                document.body.classList.add('sidebar-collapsed');
            } else {
                document.body.classList.remove('sidebar-collapsed');
            }
        }
        document.body.classList.remove('sidebar-mobile-open');

        // Atualizar Main Content
        const newMain = doc.getElementById('main-content');
        if (newMain && mainContent) {
            mainContent.innerHTML = newMain.innerHTML;
            mainContent.className = newMain.className;
            mainContent.scrollTop = 0;
            mainContent.style.opacity = '1';
        }

        // Sincronizar Modais de Nível Superior (Filhos diretos do body) para document.body
        if (doc.body) {
            const oldModals = Array.from(document.body.children).filter(el => {
                if (['MAIN', 'SCRIPT', 'APP-HEADER', 'APP-SIDEBAR', 'CANVAS'].includes(el.tagName)) return false;
                const id = el.id || '';
                if (id === 'audit-global-popover' || id === 'mobile-bottom-nav' || id === 'sidebar-mobile-backdrop' || id === 'mobile-dropdown-backdrop' || id === 'btn-scroll-bottom' || el.hasAttribute('data-modal-ignore')) return false;
                const className = (typeof el.className === 'string') ? el.className : '';
                return id.includes('modal') || id.includes('confirm') || className.includes('fixed');
            });
            oldModals.forEach(m => m.remove());

            const newModals = Array.from(doc.body.children).filter(el => {
                if (['MAIN', 'SCRIPT', 'APP-HEADER', 'APP-SIDEBAR', 'CANVAS'].includes(el.tagName)) return false;
                const id = el.id || '';
                if (id === 'audit-global-popover' || id === 'mobile-bottom-nav' || id === 'sidebar-mobile-backdrop' || id === 'mobile-dropdown-backdrop' || id === 'btn-scroll-bottom' || el.hasAttribute('data-modal-ignore')) return false;
                const className = (typeof el.className === 'string') ? el.className : '';
                return id.includes('modal') || id.includes('confirm') || className.includes('fixed');
            });
            newModals.forEach(modal => {
                document.body.appendChild(modal.cloneNode(true));
            });
            if (window.ModalStackManager && typeof window.ModalStackManager.rescan === 'function') {
                window.ModalStackManager.rescan();
            }
        }

        // Limpar mapa antigo se estiver navegando para fora da página de mapa
        if (window.mapOSsInstance && typeof window.mapOSsInstance.remove === 'function') {
            try { window.mapOSsInstance.remove(); } catch(e) {}
            window.mapOSsInstance = null;
        }

        // Atualizar histórico de navegação do navegador
        if (pushState) {
            window.history.pushState({ url: targetUrl }, '', targetUrl);
        }

        // Atualizar flag de visão manutentor
        window.isManutentorView = targetUrl.toLowerCase().includes('manutentor');

        // Atualizar sidebar
        updateSidebarActiveState(targetUrl);

        // Recriar scripts inline no body do documento alvo (ex: inicialização do mapa em Mapa.html)
        const bodyInlineScripts = Array.from(doc.body.querySelectorAll('script')).filter(s => {
            const isSrc = s.hasAttribute('src');
            const text = s.textContent || '';
            const isThreeCanvas = text.includes('bg-canvas') || text.includes('THREE.WebGLRenderer');
            return !isSrc && !isThreeCanvas;
        });

        // Limpar scripts inline SPA anteriores para evitar acúmulo no body
        document.querySelectorAll('script[data-spa-inline-script="true"]').forEach(s => s.remove());

        bodyInlineScripts.forEach(script => {
            try {
                const newScript = document.createElement('script');
                newScript.setAttribute('data-spa-inline-script', 'true');
                newScript.textContent = script.textContent;
                document.body.appendChild(newScript);
            } catch(e) {
                console.warn('⚠️ Erro ao executar script inline durante transição SPA:', e);
            }
        });

        // Reiniciar controller correspondente
        reinitPageControllers(targetUrl);
        if (window.MobileTableCards && typeof window.MobileTableCards.rescan === 'function') {
            window.MobileTableCards.rescan();
        }

        // Se Tailwind CDN estiver ativo, solicitar releitura das novas classes injetadas
        if (window.tailwind && typeof window.tailwind.refresh === 'function') {
            try { window.tailwind.refresh(); } catch (e) {}
        }

        // Re-inicializar botão flutuante de scroll
        if (typeof window.initScrollToBottomButton === 'function') {
            window.initScrollToBottomButton();
        }

    } catch (err) {
        console.warn('⚠️ Falha no carregamento SPA:', err);
        window.location.href = targetUrl;
    }
};

/**
 * Global Scroll Floating Action Button (FAB) Initialization
 * Gerencia o botão flutuante de rolar até o fundo/topo nos painéis da aplicação
 */
window.initScrollToBottomButton = function() {
    let scrollBtn = document.getElementById('btn-scroll-bottom');
    if (!scrollBtn) {
        scrollBtn = document.createElement('button');
        scrollBtn.id = 'btn-scroll-bottom';
        scrollBtn.className = 'fixed bottom-[68px] right-3 md:bottom-6 md:right-6 z-40 w-10 h-10 md:w-12 md:h-12 rounded-full bg-secondary/90 md:bg-secondary text-on-secondary shadow-md md:shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 transition-all duration-300 flex items-center justify-center cursor-pointer opacity-0 pointer-events-none group border border-surface-container-lowest/30';
        scrollBtn.setAttribute('title', 'Rolar até o fundo');
        scrollBtn.setAttribute('aria-label', 'Rolar até o fundo');
        scrollBtn.setAttribute('onclick', 'window.handleScrollFABClick()');
        scrollBtn.innerHTML = `<span id="btn-scroll-bottom-icon" class="material-symbols-outlined text-[20px] md:text-[24px] transition-transform duration-300 group-hover:translate-y-0.5">arrow_downward</span>`;
        document.body.appendChild(scrollBtn);
    } else if (scrollBtn.parentElement !== document.body) {
        document.body.appendChild(scrollBtn);
    }

    const mainContent = document.getElementById('main-content');
    if (!mainContent) return;

    const getTableTargets = () => {
        const container = document.getElementById('main-content') || document.documentElement;
        // Identifica tabelas visíveis ou seus cards na página
        const tables = Array.from(container.querySelectorAll('table[id]')).filter(tbl => {
            return tbl.offsetWidth > 0 && tbl.offsetHeight > 0 && !tbl.closest('.hidden');
        });
        if (tables.length <= 1) return [];

        // Mapeia para os containers dos cards (ou o próprio elemento da tabela)
        return tables.map(tbl => {
            const card = tbl.closest('.col-span-12') || tbl.parentElement;
            return card || tbl;
        });
    };

    const updateVisibility = () => {
        const container = document.getElementById('main-content') || document.documentElement;
        const scrollTop = container.scrollTop || window.scrollY || 0;
        const scrollHeight = container.scrollHeight || document.documentElement.scrollHeight || 0;
        const clientHeight = container.clientHeight || window.innerHeight || 0;

        const btn = document.getElementById('btn-scroll-bottom');
        const icon = document.getElementById('btn-scroll-bottom-icon');
        if (!btn) return;

        // Exibe o botão apenas se o conteúdo for maior que a tela visível por pelo menos 50px
        const isScrollable = scrollHeight > clientHeight + 50;

        if (isScrollable) {
            btn.classList.remove('opacity-0', 'pointer-events-none');
            btn.classList.add('opacity-100', 'pointer-events-auto');

            const isNearBottom = (scrollTop + clientHeight) >= (scrollHeight - 100);

            if (isNearBottom) {
                btn.setAttribute('title', 'Rolar até o topo');
                btn.setAttribute('aria-label', 'Rolar até o topo');
                if (icon) {
                    icon.textContent = 'arrow_upward';
                    icon.className = 'material-symbols-outlined text-[20px] md:text-[24px] transition-transform duration-300 group-hover:-translate-y-0.5';
                }
            } else {
                const tableTargets = getTableTargets();
                const titleText = tableTargets.length > 1 ? 'Ir para próxima tabela' : 'Rolar até o fundo';
                btn.setAttribute('title', titleText);
                btn.setAttribute('aria-label', titleText);
                if (icon) {
                    icon.textContent = 'arrow_downward';
                    icon.className = 'material-symbols-outlined text-[20px] md:text-[24px] transition-transform duration-300 group-hover:translate-y-0.5';
                }
            }
        } else {
            btn.classList.remove('opacity-100', 'pointer-events-auto');
            btn.classList.add('opacity-0', 'pointer-events-none');
        }
    };

    window.handleScrollFABClick = function() {
        const container = document.getElementById('main-content') || document.documentElement;
        const target = document.getElementById('main-content') || window;
        const scrollTop = container.scrollTop || window.scrollY || 0;
        const scrollHeight = container.scrollHeight || document.documentElement.scrollHeight || 0;
        const clientHeight = container.clientHeight || window.innerHeight || 0;

        const isNearBottom = (scrollTop + clientHeight) >= (scrollHeight - 100);

        if (isNearBottom) {
            if (target.scrollTo) {
                target.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
                target.scrollTop = 0;
            }
            return;
        }

        const tableTargets = getTableTargets();
        if (tableTargets.length > 1) {
            const containerRect = container.getBoundingClientRect ? container.getBoundingClientRect() : { top: 0 };
            
            // Procura a próxima tabela que esteja abaixo da posição de visualização atual
            let nextTargetPos = null;
            for (let i = 0; i < tableTargets.length; i++) {
                const el = tableTargets[i];
                const rect = el.getBoundingClientRect();
                const posInContainer = (rect.top - containerRect.top) + scrollTop;

                // Margem de 35px para evitar considerar a tabela atual como "próxima" caso já esteja focada nela
                if (posInContainer > scrollTop + 35) {
                    nextTargetPos = posInContainer;
                    break;
                }
            }

            if (nextTargetPos !== null) {
                // Deixa um respiro de 12px acima do título do card da tabela
                const finalScroll = Math.max(0, nextTargetPos - 12);
                if (target.scrollTo) {
                    target.scrollTo({ top: finalScroll, behavior: 'smooth' });
                } else {
                    target.scrollTop = finalScroll;
                }
                return;
            }
        }

        // Fallback: Rola até o final se não houver próximas tabelas ou se estiver na última
        if (target.scrollTo) {
            target.scrollTo({ top: container.scrollHeight || scrollHeight, behavior: 'smooth' });
        } else {
            target.scrollTop = container.scrollHeight || scrollHeight;
        }
    };

    let isScrollingUpdate = false;
    const throttledUpdateVisibility = () => {
        if (!isScrollingUpdate) {
            isScrollingUpdate = true;
            window.requestAnimationFrame(() => {
                updateVisibility();
                isScrollingUpdate = false;
            });
        }
    };

    mainContent.removeEventListener('scroll', throttledUpdateVisibility);
    mainContent.addEventListener('scroll', throttledUpdateVisibility, { passive: true });
    window.removeEventListener('resize', throttledUpdateVisibility);
    window.addEventListener('resize', throttledUpdateVisibility, { passive: true });

    updateVisibility();
    setTimeout(updateVisibility, 300);
    setTimeout(updateVisibility, 1000);
    setTimeout(updateVisibility, 2500);
};

// Auto-inicialização na carga do documento
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.initScrollToBottomButton());
} else {
    window.initScrollToBottomButton();
}

// Intercepta cliques nos links da sidebar e navegação interna da aplicação
document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href]');
    if (!link) return;

    const href = link.getAttribute('href');
    if (!href || href === '#' || href.startsWith('javascript:')) return;

    // Se for link para páginas HTML internas do app (Painel.html, Auditoria.html, Mapa.html, Painel-Manutentor.html, Medicao.html, etc.)
    if (href.endsWith('.html') || href.includes('.html?')) {
        const cleanHref = href.split('?')[0].toLowerCase();
        if (cleanHref.includes('painel') || cleanHref.includes('auditoria') || cleanHref.includes('mapa') || cleanHref.includes('manutentor') || cleanHref.includes('relat') || cleanHref.includes('foto') || cleanHref.includes('medicao') || cleanHref.includes('plaqueta')) {
            e.preventDefault();
            if (typeof window.closeMobileSidebar === 'function') window.closeMobileSidebar();
            window.navigateSPA(href, true);
        }
    }
});

// Suporte para botões voltar / avançar do navegador
if (!window._spaPopstateBound) {
    window._spaPopstateBound = true;
    window.addEventListener('popstate', () => {
        const page = window.location.pathname.split('/').pop() || 'Painel.html';
        window.navigateSPA(page + window.location.search, false);
    });
}


