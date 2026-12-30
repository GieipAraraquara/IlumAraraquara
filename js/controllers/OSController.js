(function() {
    if (window.OSController) return;

/**
 * OSController — Controlador Unificado de Ordens de Serviço
 * Consolida os fluxos de Painel, Auditoria e Modal Unificado orientado ao estado da OS.
 */
class OSController {
    constructor() {
        this.service = (window.ChamadosService && typeof window.ChamadosService === 'function') ? new window.ChamadosService() : null;
        this.medicaoService = window.MedicaoService ? new window.MedicaoService() : null;
        this.pageContext = this.detectPageContext();
        this.userRole = '';

        // Listas compartilhadas e específicas
        this.chamadosList = [];
        this.concludedList = [];
        this.auditDivergentList = [];
        this.pracaServicesList = [];
        this.emergenciaServicesList = [];
        this.viariaConcludedList = [];
        this._itemsByIdMap = new Map();

        // Filtros do Painel
        this.activeFilters = {
            search: '',
            smartSearch: {
                activeMode: 'auto',
                liveText: '',
                chips: [],
                includeAllStatuses: true
            },
            protocol: '',
            protocolPrefix: '',
            datePredicate: null,
            problem: ['all'],
            status: ['all'],
            termometroFilter: null
        };
        this.termometroPeriodoDias = 7;
        this._lastTermometroSnapshot = null;

        // Estado da Paginação Remota e SmartSearch da Auditoria
        this.completedPagination = {
            page: 1,
            pageSize: 20,
            total: 0,
            totalPages: 1,
            isLoading: false,
            items: []
        };
        this.smartSearchState = {
            activeMode: 'auto',
            liveText: '',
            chips: [],
            includeAllStatuses: true
        };
        this._lastRemoteSmartKey = '';
        this._remoteSmartTimer = null;
    }

    detectPageContext() {
        try {
            const pathStr = String(window.location.pathname || window.location.href || '').toLowerCase();
            if (pathStr.includes('auditoria') || Boolean(document.getElementById('completed-services-table'))) {
                return 'auditoria';
            }
            if (pathStr.includes('painel') || Boolean(document.getElementById('pendentes-os-table'))) {
                return 'painel';
            }
        } catch (e) {}
        return 'auxiliar';
    }

    setSmartSearchState(smartState) {
        if (this.detectPageContext() === 'auditoria') {
            return this.setSmartSearchStateAuditoria(smartState);
        }
        this.activeFilters.smartSearch = smartState || {
            activeMode: 'auto',
            liveText: '',
            chips: [],
            includeAllStatuses: true
        };
        this.activeFilters.search = this.activeFilters.smartSearch.liveText || '';
        this.renderTable();
        if (typeof window.applyCombinedFilters === 'function') {
            window.applyCombinedFilters();
        }
    }

    selectFilteredForRoute() {
        if (typeof window.toggleModoRotaPainel === 'function') {
            window.toggleModoRotaPainel(true);
        }
        const master = document.getElementById('chk-rota-painel-all-os');
        if (master) master.checked = true;
        if (typeof window.toggleSelecionarTodasRotaPainel === 'function') {
            window.toggleSelecionarTodasRotaPainel({ checked: true }, 'os');
        }
        window.MobileTableCards?.syncAll?.();
    }

    isManutentorUser() {
        if (this.userRole === 'manutentor') return true;
        try {
            if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
                const role = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
                if (role === 'manutentor') return true;
            }
            if (window.usuarioLogadoSupabase) {
                const r = String(window.usuarioLogadoSupabase.role || window.usuarioLogadoSupabase.cargo || '').toLowerCase();
                if (r.includes('manutencao') || r.includes('manutentor') || r.includes('tecnico')) return true;
            }
            const localRole = String(localStorage.getItem('user_role') || '').toLowerCase();
            if (localRole.includes('manutentor')) return true;
            if (Boolean(window.isManutentorView) || (document.body && document.body.classList.contains('manutentor-view')) || (window.location.href && window.location.href.toLowerCase().includes('manutentor'))) {
                return true;
            }
        } catch (e) {}
        return false;
    }

    async init() {
        this.pageContext = this.detectPageContext();
        console.log(`🚀 [OSController] Inicializando controlador unificado (modo: ${this.pageContext})...`);

        if (this.pageContext === 'auditoria') {
            if (window.AuthGuard) {
                const authData = await window.AuthGuard.requireAuth();
                if (!authData) return;
                const role = window.AuthGuard.getUserRole(authData.user, authData.profile);
                this.userRole = role;
                if (role !== 'admin' && role !== 'manutentor') {
                    const redirectUrl = window.AuthGuard.getRedirectUrlForUser(authData);
                    try { if (document.documentElement) document.documentElement.style.display = 'none'; } catch (e) {}
                    window.location.href = redirectUrl;
                    return;
                }
            }
            this.syncHeaderTooltips();
            this.bindAuditoriaEvents();
            await this.loadDataAuditoria();
            if (typeof window.initAuditColumnsManager === 'function') {
                window.initAuditColumnsManager();
            }
            if (typeof window.updateAuditActionButtons === 'function') {
                window.updateAuditActionButtons();
            }
        } else if (this.pageContext === 'painel') {
            this.setupPainelEventListeners();
            await this.loadDataPainel();
        } else {
            this.setupGlobalAuditTooltip();
        }

        // Deep-link via notificação (?protocolo=XXXX): abre o modal da OS automaticamente
        try {
            const urlParams = new URLSearchParams(window.location.search);
            const protocoloParam = urlParams.get('protocolo');
            if (protocoloParam && typeof this.abrirDetalhesOSModal === 'function') {
                await this.abrirDetalhesOSModal(protocoloParam);
                urlParams.delete('protocolo');
                const novaQuery = urlParams.toString();
                const novaUrl = window.location.pathname + (novaQuery ? `?${novaQuery}` : '') + window.location.hash;
                window.history.replaceState({}, '', novaUrl);
            }
        } catch (e) {
            console.warn('⚠️ [OSController] Falha ao processar parâmetro ?protocolo:', e);
        }
    }

    async loadData(forceRefresh = false) {
        this.pageContext = this.detectPageContext();
        if (this.pageContext === 'auditoria') {
            return await this.loadDataAuditoria();
        }
        if (this.pageContext === 'painel') {
            return await this.loadDataPainel(forceRefresh);
        }
    }

    updateKPIs(auditList = null) {
        if (this.detectPageContext() === 'auditoria') {
            return this.updateKPIsAuditoria(auditList || this.concludedList || []);
        }
        return this.updateKPIsPainel();
    }


    // =========================================================================
    // MÓDULO PAINEL
    // =========================================================================

    showSkeletons() {
        if (!document.getElementById('os-table')) return;
        const kpiGrid = document.querySelector('.grid.grid-cols-12.gap-card-gap.mb-card-gap');
        if (kpiGrid && kpiGrid.children.length >= 4) {
            const kpiCards = kpiGrid.children;
            const card0 = kpiCards[0].querySelector('.font-headline-lg');
            if (card0) card0.innerHTML = '<div class="h-8 w-20 bg-surface-container-high animate-pulse rounded my-1"></div>';

            const card1 = kpiCards[1].querySelector('.font-headline-lg');
            if (card1) card1.innerHTML = '<div class="h-8 w-16 bg-surface-container-high animate-pulse rounded my-1"></div>';

            const card2 = kpiCards[2].querySelector('.font-headline-lg');
            if (card2) card2.innerHTML = '<div class="h-8 w-20 bg-surface-container-high animate-pulse rounded my-1"></div>';
            const rate2 = kpiCards[2].querySelector('.font-label-sm');
            if (rate2) rate2.innerHTML = '<div class="h-3.5 w-28 bg-surface-container-high animate-pulse rounded inline-block"></div>';

            const card3 = kpiCards[3].querySelector('.font-headline-lg');
            if (card3) card3.innerHTML = '<div class="h-8 w-24 bg-surface-container-high animate-pulse rounded my-1"></div>';
        }

        const tbodyMain = document.querySelector('#os-table tbody');
        if (window.prorrogacoesController) {
            if (!window.isManutentorView) {
                window.prorrogacoesController.carregarTabelaGestor();
            } else {
                window.prorrogacoesController.carregarStatusManutentor();
            }
        }
        const tbodyPendentes = document.querySelector('#pendentes-os-table tbody');
        const noResultsRowMain = document.getElementById('no-audit-results');
        const noResultsRowPendentes = document.getElementById('no-pendentes-results');

        [
            { tbody: tbodyMain, noResults: noResultsRowMain },
            { tbody: tbodyPendentes, noResults: noResultsRowPendentes }
        ].forEach(({ tbody, noResults }) => {
            if (tbody) {
                if (noResults) noResults.classList.add('hidden');
                Array.from(tbody.querySelectorAll('tr')).forEach(tr => {
                    if (tr.id !== 'no-audit-results' && tr.id !== 'no-pendentes-results') tr.remove();
                });
                for (let i = 0; i < 3; i++) {
                    const tr = document.createElement('tr');
                    tr.className = 'skeleton-row border-b border-outline-variant bg-surface-container-lowest align-middle';
                    tr.innerHTML = `
                        <td class="py-3.5 px-5 align-middle"><div class="h-4 w-28 bg-surface-container-high animate-pulse rounded"></div></td>
                        <td class="py-3.5 px-5 align-middle"><div class="h-4 w-12 bg-surface-container-high animate-pulse rounded"></div></td>
                        <td class="py-3.5 px-5 align-middle"><div class="h-4 w-48 bg-surface-container-high animate-pulse rounded"></div></td>
                        <td class="py-3.5 px-5 align-middle"><div class="h-7 w-36 bg-surface-container-high animate-pulse rounded-full"></div></td>
                        <td class="py-3.5 px-5 align-middle"><div class="h-7 w-32 bg-surface-container-high animate-pulse rounded-full"></div></td>
                        <td class="py-3.5 px-5 align-middle text-center">
                            <div class="flex items-center justify-center gap-2">
                                <div class="h-6 w-6 bg-surface-container-high animate-pulse rounded"></div>
                                <div class="h-6 w-6 bg-surface-container-high animate-pulse rounded"></div>
                            </div>
                        </td>
                    `;
                    tbody.appendChild(tr);
                }
            }
        });
    }

    /**
     * Loads Chamados from backend service and renders UI
     */
    async loadDataPainel(forceRefresh = false) {
        try {
            this.showSkeletons();
            if (window.ConfiguracoesService) {
                try {
                    await window.ConfiguracoesService.obterConfiguracoes();
                } catch(e) {}
            }
            let list = await this.service.getChamadosList(forceRefresh);
            if (typeof window !== 'undefined' && Boolean(window.isManutentorView)) {
                list = list.filter(item => {
                    const st = (item.normalizedStatus || item.status || '').toLowerCase().trim();
                    const rawSt = (item.rawStatus || '').toLowerCase().trim();
                    return st !== 'pendente' && rawSt !== 'pendente' && st !== 'bloqueada' && rawSt !== 'bloqueada';
                });
            }
            // Ordenar da data de liberação/início de SLA mais antiga para a mais nova (ascendente)
            list.sort((a, b) => {
                const rawA = a.dataLiberacao || a.dataAbertura;
                const rawB = b.dataLiberacao || b.dataAbertura;
                const dateA = rawA ? new Date(rawA).getTime() : 0;
                const dateB = rawB ? new Date(rawB).getTime() : 0;
                return dateA - dateB;
            });
            this.chamadosList = list;
            this.updateKPIsPainel();
            this.renderTable();
        } catch (err) {
            console.error('❌ [OSController] Erro ao carregar dados:', err);
        }
    }

    /**
     * Updates KPI statistics cards in Painel.html
     */
    updateKPIsPainel() {
        if (!document.getElementById('os-table')) return;
        const metrics = this.service.calculateMetrics(this.chamadosList);
        
        const kpiGrid = document.querySelector('.grid.grid-cols-12.gap-card-gap.mb-card-gap');
        if (!kpiGrid) return;

        const kpiCards = kpiGrid.children;
        if (kpiCards.length >= 4) {
            // Total OS
            const totalEl = kpiCards[0].querySelector('.font-headline-lg');
            if (totalEl) totalEl.textContent = metrics.totalOS;

            // Em Aberto
            const abertoEl = kpiCards[1].querySelector('.font-headline-lg');
            if (abertoEl) abertoEl.textContent = metrics.emAberto;

            // Concluídas
            const concluidasEl = kpiCards[2].querySelector('.font-headline-lg');
            if (concluidasEl) concluidasEl.textContent = metrics.concluidas;
            const concluidasRateEl = kpiCards[2].querySelector('.font-label-sm');
            if (concluidasRateEl) concluidasRateEl.textContent = `${metrics.completionRate} taxa de conclusão`;

            // Tempo Médio
            const avgEl = kpiCards[3].querySelector('.font-headline-lg');
            if (avgEl) avgEl.innerHTML = `${metrics.avgResolutionDays} <span class="text-body-lg font-body-lg">dias</span>`;
        }

        // Atualiza o Termômetro da Contratada usando os dados já carregados em memória
        this.updateTermometroContratada();
    }

    /**
     * Verifica se um chamado está em aberto para fins de fiscalização da contratada
     * (apenas 'aberto' e 'em_andamento' — exclui concluídas, canceladas, rejeitadas, pendentes e bloqueadas).
     */
    _isAbertoContratada(item) {
        if (!item) return false;
        const st = String(item.normalizedStatus || item.status || '').toLowerCase().trim();
        return st === 'aberto' || st === 'em_andamento';
    }

    /**
     * Retorna a data de abertura válida (Date) de um chamado
     */
    _getDataAberturaValida(item) {
        if (!item || !item.dataAbertura) return null;
        const d = item.dataAbertura instanceof Date ? item.dataAbertura : new Date(item.dataAbertura);
        return isNaN(d.getTime()) ? null : d;
    }

    /**
     * Retorna a data de liberação/aviso à empresa válida (Date), com fallback para dataAbertura
     * apenas em OSs já liberadas (nunca em pendentes/bloqueadas sem liberação).
     */
    _getDataLiberacaoValida(item) {
        if (!item) return null;
        const cand = item.dataLiberacao || item.rawRow?.data_liberacao || null;
        if (cand) {
            const d = cand instanceof Date ? cand : new Date(cand);
            if (!isNaN(d.getTime())) return d;
        }
        const stNorm = String(item.normalizedStatus || item.status || '').toLowerCase().trim();
        if (stNorm === 'pendente' || stNorm === 'bloqueada') return null;
        return this._getDataAberturaValida(item);
    }

    /**
     * Retorna a data de conclusão válida (Date) de um chamado concluído
     */
    _getDataConclusaoValida(item) {
        if (!item) return null;
        const cand = item.dataConclusao || item.rawRow?.data_fechamento || item.rawRow?.data_conclusao || null;
        if (!cand) return null;
        const d = cand instanceof Date ? cand : new Date(cand);
        return isNaN(d.getTime()) ? null : d;
    }

    /**
     * Classifica o SLA de uma OS em aberto em: 'atrasado' | 'alerta' | 'ok'.
     * Usa diretamente a régua contratual unificada de ChamadoModel.calcularSLA().
     */
    _classificarSlaAberto(item) {
        if (!item || typeof item.calcularSLA !== 'function') return 'ok';
        const cfg = window.AppSettings || (window.ConfiguracoesService ? window.ConfiguracoesService.defaultValues : undefined);
        const res = item.calcularSLA(cfg);
        if (!res) return 'ok';
        if (res.statusSla === 'atrasado') return 'atrasado';
        if (res.statusSla === 'critico' || res.statusSla === 'amarelo') return 'alerta';
        return 'ok';
    }

    /**
     * Retorna a idade em dias corridos (float) desde a liberação da OS para a empresa
     */
    _getIdadeDias(item, agoraMs = Date.now()) {
        const d = this._getDataLiberacaoValida(item);
        if (!d) return 0;
        return Math.max(0, (agoraMs - d.getTime()) / (24 * 3600 * 1000));
    }

    /**
     * Verifica se um item atende ao filtro ativo do Termômetro da Iluminação Pública
     */
    _matchesTermometroFilter(item, filter) {
        if (!filter || !filter.type || !filter.value) return true;

        if (filter.type === 'balanco') {
            const diasPeriodo = this.termometroPeriodoDias || 7;
            const agora = new Date();
            const agoraMs = agora.getTime();
            const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
            const inicioPeriodo = new Date(inicioHoje.getTime());
            inicioPeriodo.setDate(inicioPeriodo.getDate() - (diasPeriodo - 1));
            const inicioPeriodoMs = inicioPeriodo.getTime();
            const stNorm = String(item.normalizedStatus || item.status || '').toLowerCase().trim();

            if (filter.value === 'entraram') {
                if (stNorm === 'cancelada' || stNorm === 'rejeitada') return false;
                const dAb = this._getDataLiberacaoValida(item);
                return Boolean(dAb && dAb.getTime() >= inicioPeriodoMs && dAb.getTime() <= agoraMs);
            }
            if (filter.value === 'fecharam') {
                if (stNorm !== 'concluida') return false;
                const dCon = this._getDataConclusaoValida(item);
                return Boolean(dCon && dCon.getTime() >= inicioPeriodoMs && dCon.getTime() <= agoraMs);
            }
            return true;
        }

        if (filter.type === 'dia') {
            const stNorm = String(item.normalizedStatus || item.status || '').toLowerCase().trim();
            const fmtKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            if (filter.mode === 'abertas') {
                if (stNorm === 'cancelada' || stNorm === 'rejeitada') return false;
                const dAb = this._getDataLiberacaoValida(item);
                return Boolean(dAb && fmtKey(dAb) === filter.value);
            }
            if (stNorm !== 'concluida') return false;
            const dCon = this._getDataConclusaoValida(item);
            return Boolean(dCon && fmtKey(dCon) === filter.value);
        }

        if (!this._isAbertoContratada(item)) return false;

        if (filter.type === 'sla') {
            return this._classificarSlaAberto(item) === filter.value;
        }
        if (filter.type === 'aging') {
            const dias = this._getIdadeDias(item);
            if (filter.value === '0-2') return dias < 3;
            if (filter.value === '3-5') return dias >= 3 && dias < 6;
            if (filter.value === '6-10') return dias >= 6 && dias < 10;
            if (filter.value === '10plus') return dias >= 10;
        }
        return true;
    }

    /**
     * Altera o período do Termômetro (1 = Hoje, 7 = 7 dias, 30 = 30 dias)
     */
    setTermometroPeriodo(dias) {
        const valid = [1, 7, 30].includes(Number(dias)) ? Number(dias) : 7;
        this.termometroPeriodoDias = valid;
        document.querySelectorAll('.term-period-btn').forEach(btn => {
            const active = Number(btn.dataset.termPeriod) === valid;
            btn.className = active
                ? 'term-period-btn px-2.5 py-1 text-[11px] font-bold rounded-md bg-secondary text-white shadow-sm transition-all cursor-pointer'
                : 'term-period-btn px-2.5 py-1 text-[11px] font-bold rounded-md text-on-surface-variant hover:text-on-surface transition-all cursor-pointer';
        });
        this.updateTermometroContratada();
        if (this.activeFilters.termometroFilter?.type === 'balanco') {
            const pLbl = valid === 1 ? 'Hoje' : `Últimos ${valid} dias`;
            this.activeFilters.termometroFilter.label = this.activeFilters.termometroFilter.value === 'entraram'
                ? `Entraram (${pLbl})`
                : `Fecharam (${pLbl})`;
            this.renderTable();
        }
    }

    /**
     * Ativa/desativa um filtro rápido do Termômetro (Balanço, SLA ou Idade) na tabela principal
     */
    toggleTermometroFilter(type, value) {
        const current = this.activeFilters.termometroFilter;
        const diasPeriodo = this.termometroPeriodoDias || 7;
        const pLbl = diasPeriodo === 1 ? 'Hoje' : `Últimos ${diasPeriodo} dias`;
        const labels = {
            'balanco:entraram': `Entraram (${pLbl})`,
            'balanco:fecharam': `Fecharam (${pLbl})`,
            'sla:atrasado': 'SLA: Vencidas',
            'sla:alerta': 'SLA: Vencendo / Críticas',
            'sla:ok': 'SLA: No prazo',
            'aging:0-2': 'Idade: 0–2 dias',
            'aging:3-5': 'Idade: 3–5 dias',
            'aging:6-10': 'Idade: 6–10 dias',
            'aging:10plus': 'Idade: +10 dias'
        };
        const key = `${type}:${value}`;

        if (current && current.type === type && current.value === value) {
            this.activeFilters.termometroFilter = null;
        } else {
            this.activeFilters.termometroFilter = {
                type,
                value,
                label: labels[key] || key
            };
        }

        this.syncTermometroFilterButtons();
        this.renderTable();

        if (this.activeFilters.termometroFilter) {
            const tableEl = document.getElementById('os-table');
            if (tableEl && typeof tableEl.scrollIntoView === 'function') {
                tableEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    }

    /**
     * Ativa/desativa filtro por um dia específico ao clicar em uma barra do mini-gráfico
     */
    toggleTermometroDiaFilter(dateKey, labelDia, closedCount = 0, openedCount = 0) {
        const current = this.activeFilters.termometroFilter;
        if (current && current.type === 'dia' && current.value === dateKey) {
            this.activeFilters.termometroFilter = null;
        } else {
            const mode = (Number(closedCount) === 0 && Number(openedCount) > 0) ? 'abertas' : 'concluidas';
            const prefix = mode === 'abertas' ? 'Abertas em' : 'Concluídas em';
            this.activeFilters.termometroFilter = {
                type: 'dia',
                value: dateKey,
                mode,
                label: `${prefix} ${labelDia}`
            };
        }

        this.syncTermometroFilterButtons();
        this.renderTable();

        if (window.matchMedia && window.matchMedia('(hover: none)').matches) {
            const barEl = document.querySelector(`.term-spark-bar[data-spark-key="${dateKey}"]`);
            if (barEl) {
                this._showSparklineTooltip(barEl);
                clearTimeout(this._sparkTouchTimer);
                this._sparkTouchTimer = setTimeout(() => this._hideSparklineTooltip(), 2600);
            }
        }

        if (this.activeFilters.termometroFilter) {
            const tableEl = document.getElementById('os-table');
            if (tableEl && typeof tableEl.scrollIntoView === 'function') {
                tableEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    }

    clearTermometroFilter() {
        this.activeFilters.termometroFilter = null;
        this.syncTermometroFilterButtons();
        this.renderTable();
    }

    syncTermometroFilterButtons() {
        const current = this.activeFilters.termometroFilter;
        const activeKey = current ? `${current.type}:${current.value}` : '';
        document.querySelectorAll('.term-filter-btn').forEach(btn => {
            const isActive = btn.dataset.termFilter === activeKey;
            btn.classList.toggle('ring-2', isActive);
            btn.classList.toggle('ring-secondary', isActive);
            btn.classList.toggle('ring-offset-1', isActive);
            btn.classList.toggle('shadow-sm', isActive);
        });
        document.querySelectorAll('.term-spark-bar').forEach(barWrap => {
            const isActive = current && current.type === 'dia' && barWrap.dataset.sparkKey === current.value;
            const inner = barWrap.firstElementChild;
            if (inner) {
                inner.classList.toggle('ring-2', Boolean(isActive));
                inner.classList.toggle('ring-secondary', Boolean(isActive));
                inner.classList.toggle('ring-offset-1', Boolean(isActive));
            }
        });
    }

    _applyTermometroCollapseUI(isCollapsed) {
        const body = document.getElementById('termometro-body');
        const icon = document.getElementById('icon-termometro-toggle');
        const summary = document.getElementById('termometro-mobile-summary');
        const controlsRow = document.getElementById('termometro-controls-row');
        if (body) body.classList.toggle('hidden', isCollapsed);
        if (icon) icon.textContent = isCollapsed ? 'expand_more' : 'expand_less';
        if (summary) summary.classList.toggle('hidden', !isCollapsed);
        if (controlsRow) {
            controlsRow.classList.toggle('hidden', isCollapsed);
            controlsRow.classList.toggle('flex', !isCollapsed);
        }
    }

    /**
     * Recolhe/expande o corpo do Termômetro (preferência salva no navegador)
     */
    toggleTermometroCollapse() {
        const body = document.getElementById('termometro-body');
        if (!body) return;
        const willCollapse = !body.classList.contains('hidden');
        this._applyTermometroCollapseUI(willCollapse);
        try {
            localStorage.setItem('termometro_contratada_collapsed', willCollapse ? '1' : '0');
        } catch (e) {}
    }

    _restoreTermometroCollapseState() {
        let saved = null;
        try {
            saved = localStorage.getItem('termometro_contratada_collapsed');
        } catch (e) {}
        if (saved === '1') {
            this._applyTermometroCollapseUI(true);
        } else if (saved === null && typeof window !== 'undefined' && window.innerWidth < 768) {
            this._applyTermometroCollapseUI(true);
        } else {
            this._applyTermometroCollapseUI(false);
        }
    }

    /**
     * Calcula e renderiza o Termômetro da Contratada sem nenhuma consulta extra ao Supabase
     */
    updateTermometroContratada() {
        const container = document.getElementById('container-termometro-contratada');
        if (!container) return;

        this._restoreTermometroCollapseState();

        const list = Array.isArray(this.chamadosList) ? this.chamadosList : [];
        const diasPeriodo = this.termometroPeriodoDias || 7;
        const agora = new Date();
        const agoraMs = agora.getTime();

        const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
        const inicioPeriodo = new Date(inicioHoje.getTime());
        inicioPeriodo.setDate(inicioPeriodo.getDate() - (diasPeriodo - 1));
        const inicioPeriodoMs = inicioPeriodo.getTime();

        // 1. Balanço da Fila (Entradas x Conclusões no período)
        let entraram = 0;
        let fecharam = 0;
        let concluidasNoPrazo = 0;
        let concluidasComSla = 0;

        // Buckets diários para o mini-gráfico (quando "Hoje", mostra os últimos 7 dias p/ dar contexto)
        const diasGrafico = diasPeriodo === 1 ? 7 : diasPeriodo;
        const inicioGrafico = new Date(inicioHoje.getTime());
        inicioGrafico.setDate(inicioGrafico.getDate() - (diasGrafico - 1));
        const bucketsMap = new Map();
        const buckets = [];
        for (let i = 0; i < diasGrafico; i++) {
            const d = new Date(inicioGrafico.getTime());
            d.setDate(d.getDate() + i);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
            const b = { key, label, fechadas: 0, abertas: 0, isToday: i === diasGrafico - 1 };
            buckets.push(b);
            bucketsMap.set(key, b);
        }
        const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

        // 2. Semáforo de SLA e Aging (somente OSs abertas)
        const slaCounts = { atrasado: 0, alerta: 0, ok: 0 };
        const agingCounts = { '0-2': 0, '3-5': 0, '6-10': 0, '10plus': 0 };
        let totalAbertas = 0;
        let maisAntigaDias = 0;

        list.forEach(item => {
            const stNorm = String(item.normalizedStatus || item.status || '').toLowerCase().trim();
            const dAb = this._getDataLiberacaoValida(item);
            if (dAb && stNorm !== 'cancelada' && stNorm !== 'rejeitada') {
                const abMs = dAb.getTime();
                if (abMs >= inicioPeriodoMs && abMs <= agoraMs) {
                    entraram++;
                }
                const bAb = bucketsMap.get(dateKey(dAb));
                if (bAb) bAb.abertas++;
            }

            if (stNorm === 'concluida') {
                const dCon = this._getDataConclusaoValida(item);
                if (dCon) {
                    const conMs = dCon.getTime();
                    if (conMs >= inicioPeriodoMs && conMs <= agoraMs) {
                        fecharam++;
                        if (typeof item.calcularSLA === 'function') {
                            const slaRes = item.calcularSLA();
                            if (slaRes && typeof slaRes.horasRestantes === 'number') {
                                concluidasComSla++;
                                if (slaRes.horasRestantes >= 0) concluidasNoPrazo++;
                            }
                        }
                    }
                    const bCon = bucketsMap.get(dateKey(dCon));
                    if (bCon) bCon.fechadas++;
                }
            }

            if (this._isAbertoContratada(item)) {
                totalAbertas++;
                const slaCat = this._classificarSlaAberto(item);
                slaCounts[slaCat] = (slaCounts[slaCat] || 0) + 1;

                const idade = this._getIdadeDias(item, agoraMs);
                if (idade > maisAntigaDias) maisAntigaDias = idade;
                if (idade < 3) agingCounts['0-2']++;
                else if (idade < 6) agingCounts['3-5']++;
                else if (idade < 10) agingCounts['6-10']++;
                else agingCounts['10plus']++;
            }
        });

        const saldo = entraram - fecharam;
        const ritmoMedio = diasPeriodo === 1 ? fecharam : (fecharam / diasPeriodo);
        const pctSlaCumprido = concluidasComSla > 0 ? Math.round((concluidasNoPrazo / concluidasComSla) * 100) : null;
        const pctAtrasadas = totalAbertas > 0 ? Math.round((slaCounts.atrasado / totalAbertas) * 100) : 0;

        // 3. Diagnóstico Automático da Contratada
        let statusLevel = 'ok';
        let statusLabel = 'Em dia';
        let badgeClasses = 'bg-emerald-50 text-emerald-700 border-emerald-200';
        let dotClass = 'bg-emerald-500';
        let motivoStatus = 'Operação dentro do esperado';

        const criticoPorAtraso = slaCounts.atrasado >= 5 || pctAtrasadas >= 20;
        const criticoPorSla = pctSlaCumprido !== null && pctSlaCumprido < 70;
        const atencaoPorAtraso = slaCounts.atrasado > 0 || slaCounts.alerta >= 3;
        const atencaoPorSla = pctSlaCumprido !== null && pctSlaCumprido < 85;
        const atencaoPorFila = saldo > 0;

        if (criticoPorAtraso || criticoPorSla) {
            statusLevel = 'critico';
            statusLabel = 'Crítico';
            badgeClasses = 'bg-error-container/50 text-on-error-container border-error/25';
            dotClass = 'bg-error animate-pulse';
            motivoStatus = criticoPorAtraso
                ? `${slaCounts.atrasado} OS${slaCounts.atrasado === 1 ? '' : 's'} vencida${slaCounts.atrasado === 1 ? '' : 's'} (${pctAtrasadas}% da fila)`
                : `SLA cumprido em ${pctSlaCumprido}% no período`;
        } else if (atencaoPorAtraso || atencaoPorSla || atencaoPorFila) {
            statusLevel = 'atencao';
            statusLabel = 'Atenção';
            badgeClasses = 'bg-amber-50 text-amber-800 border-amber-200';
            dotClass = 'bg-amber-500';
            if (slaCounts.atrasado > 0) motivoStatus = `${slaCounts.atrasado} OS${slaCounts.atrasado === 1 ? '' : 's'} vencida${slaCounts.atrasado === 1 ? '' : 's'}`;
            else if (atencaoPorFila) motivoStatus = `Fila cresceu +${saldo} OS${saldo === 1 ? '' : 's'} no período`;
            else if (atencaoPorSla) motivoStatus = `SLA cumprido em ${pctSlaCumprido}% no período`;
            else motivoStatus = `${slaCounts.alerta} OS${slaCounts.alerta === 1 ? '' : 's'} perto do vencimento`;
        }

        // Renderiza Header
        const badgeEl = document.getElementById('termometro-status-badge');
        if (badgeEl) {
            badgeEl.className = `inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeClasses}`;
            badgeEl.innerHTML = `<span class="w-2 h-2 rounded-full ${dotClass}"></span>${statusLabel}`;
            badgeEl.title = motivoStatus;
        }
        const subEl = document.getElementById('termometro-subtitle');
        if (subEl) subEl.textContent = motivoStatus;

        // Renderiza Balanço da Fila
        const periodoText = diasPeriodo === 1 ? 'Hoje' : `Últimos ${diasPeriodo} dias`;
        const lblPeriodo = document.getElementById('term-balanco-periodo-label');
        if (lblPeriodo) lblPeriodo.textContent = periodoText;

        const setTxt = (id, txt) => {
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
        };

        setTxt('term-entraram', String(entraram));
        setTxt('term-fecharam', String(fecharam));
        setTxt('term-mobile-entraram', String(entraram));
        setTxt('term-mobile-fecharam', String(fecharam));
        setTxt('term-saldo', saldo > 0 ? `+${saldo}` : String(saldo));

        const saldoBox = document.getElementById('term-saldo-box');
        const saldoEl = document.getElementById('term-saldo');
        const saldoHint = document.getElementById('term-saldo-hint');
        if (saldoBox && saldoEl) {
            if (saldo > 0) {
                saldoBox.className = 'rounded-lg bg-error-container/50 border border-error/25 px-2.5 py-2 text-center';
                saldoEl.className = 'text-lg font-bold text-on-error-container leading-tight mt-0.5';
                if (saldoHint) {
                    saldoHint.textContent = 'Fila aumentou';
                    saldoHint.className = 'text-[10px] font-bold text-on-error-container';
                }
            } else if (saldo < 0) {
                saldoBox.className = 'rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-2 text-center';
                saldoEl.className = 'text-lg font-bold text-emerald-700 leading-tight mt-0.5';
                if (saldoHint) {
                    saldoHint.textContent = 'Fila reduziu';
                    saldoHint.className = 'text-[10px] font-bold text-emerald-700';
                }
            } else {
                saldoBox.className = 'rounded-lg bg-surface-container-low border border-outline-variant px-2.5 py-2 text-center';
                saldoEl.className = 'text-lg font-bold text-on-surface-variant leading-tight mt-0.5';
                if (saldoHint) {
                    saldoHint.textContent = 'Fila estável';
                    saldoHint.className = 'text-[10px] font-bold text-on-surface-variant';
                }
            }
        }

        const ritmoTxt = diasPeriodo === 1
            ? `${fecharam} hoje`
            : `${ritmoMedio.toFixed(1).replace('.', ',')} OSs/dia`;
        setTxt('term-ritmo-medio', ritmoTxt);

        // Mini-gráfico: barra = concluídas, marcador horizontal = abertas (mesma escala)
        const sparkEl = document.getElementById('term-sparkline');
        const labelsEl = document.getElementById('term-sparkline-labels');
        if (sparkEl) {
            const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
            const maxVal = Math.max(1, ...buckets.map(b => Math.max(b.fechadas, b.abertas)));
            const isCompact = buckets.length > 7;
            sparkEl.innerHTML = buckets.map((b, idx) => {
                const dObj = new Date(b.key + 'T12:00:00');
                const diaSem = diasSemana[dObj.getDay()] || '';
                const hPct = b.fechadas === 0 ? 6 : Math.max(14, Math.round((b.fechadas / maxVal) * 100));
                const openPct = b.abertas === 0 ? 0 : Math.min(98, Math.max(10, Math.round((b.abertas / maxVal) * 100)));
                const barColor = b.fechadas === 0
                    ? 'bg-surface-container-high hover:bg-outline-variant'
                    : (b.isToday ? 'bg-secondary hover:opacity-90' : 'bg-emerald-500 hover:bg-emerald-600');
                const tituloDia = b.isToday ? `${diaSem}, ${b.label} (Hoje)` : `${diaSem}, ${b.label}`;
                const openMarkerHtml = b.abertas > 0
                    ? `<div class="pointer-events-none absolute left-0 right-0 flex items-center justify-center z-10" style="bottom: ${openPct}%; transform: translateY(50%);">
                        <span class="w-full h-[2px] bg-on-surface rounded-full ring-1 ring-on-primary/80"></span>
                        ${isCompact ? '' : '<span class="absolute w-1.5 h-1.5 rounded-full bg-on-surface ring-1 ring-on-primary"></span>'}
                    </div>`
                    : '';
                return `<div class="term-spark-bar relative flex-1 h-full flex items-end cursor-pointer group px-[1px]" data-spark-idx="${idx}" data-spark-key="${b.key}" data-spark-label="${b.label}" data-spark-day="${tituloDia}" data-spark-closed="${b.fechadas}" data-spark-opened="${b.abertas}" onclick="window.osController?.toggleTermometroDiaFilter('${b.key}', '${b.label}', ${b.fechadas}, ${b.abertas})" onmouseenter="window.osController?._showSparklineTooltip(this)" onmouseleave="window.osController?._hideSparklineTooltip()">
                    <div class="w-full ${barColor} rounded-t-sm transition-all duration-200 group-hover:ring-1 group-hover:ring-on-surface/20" style="height: ${hPct}%"></div>
                    ${openMarkerHtml}
                </div>`;
            }).join('');

            if (labelsEl) {
                if (buckets.length <= 7) {
                    labelsEl.innerHTML = buckets.map(b => {
                        const dObj = new Date(b.key + 'T12:00:00');
                        const shortLbl = b.isToday ? 'Hoje' : (diasSemana[dObj.getDay()] || b.label);
                        return `<span class="flex-1 text-center truncate ${b.isToday ? 'text-secondary font-bold' : ''}">${shortLbl}</span>`;
                    }).join('');
                } else {
                    const first = buckets[0]?.label || '';
                    const mid = buckets[Math.floor(buckets.length / 2)]?.label || '';
                    labelsEl.innerHTML = `<span>${first}</span><span>${mid}</span><span class="text-secondary font-bold">Hoje</span>`;
                }
            }
        }

        // Renderiza Semáforo de SLA
        const pctOf = (val) => totalAbertas > 0 ? `${Math.round((val / totalAbertas) * 100)}%` : '0%';
        setTxt('term-sla-atrasado', String(slaCounts.atrasado));
        setTxt('term-mobile-vencidas', String(slaCounts.atrasado));
        setTxt('term-sla-atrasado-pct', pctOf(slaCounts.atrasado));
        setTxt('term-sla-alerta', String(slaCounts.alerta));
        setTxt('term-sla-alerta-pct', pctOf(slaCounts.alerta));
        setTxt('term-sla-ok', String(slaCounts.ok));
        setTxt('term-sla-ok-pct', pctOf(slaCounts.ok));

        const slaCumpridoEl = document.getElementById('term-sla-cumprido');
        if (slaCumpridoEl) {
            if (pctSlaCumprido === null) {
                slaCumpridoEl.textContent = 'Sem entregas no período';
                slaCumpridoEl.className = 'font-bold text-on-surface-variant tabular-nums';
            } else {
                slaCumpridoEl.textContent = `${pctSlaCumprido}% (${concluidasNoPrazo}/${concluidasComSla})`;
                slaCumpridoEl.className = pctSlaCumprido >= 85
                    ? 'font-bold text-emerald-700 tabular-nums'
                    : (pctSlaCumprido >= 70 ? 'font-bold text-amber-700 tabular-nums' : 'font-bold text-on-error-container tabular-nums');
            }
        }

        // Renderiza Aging do Backlog
        const agingKeys = ['0-2', '3-5', '6-10', '10plus'];
        agingKeys.forEach(k => {
            const val = agingCounts[k] || 0;
            const pct = totalAbertas > 0 ? Math.round((val / totalAbertas) * 100) : 0;
            setTxt(`term-aging-${k}`, String(val));
            const bar = document.getElementById(`term-aging-bar-${k}`);
            if (bar) bar.style.width = `${val > 0 ? Math.max(4, pct) : 0}%`;
        });

        const maisAntigaEl = document.getElementById('term-mais-antiga');
        if (maisAntigaEl) {
            if (totalAbertas === 0) {
                maisAntigaEl.textContent = 'Fila zerada';
                maisAntigaEl.className = 'font-bold text-emerald-700 tabular-nums';
            } else {
                const diasInt = Math.floor(maisAntigaDias);
                maisAntigaEl.textContent = diasInt <= 0 ? 'Menos de 1 dia' : `${diasInt} dia${diasInt === 1 ? '' : 's'}`;
                maisAntigaEl.className = diasInt >= 10
                    ? 'font-bold text-on-error-container tabular-nums'
                    : (diasInt >= 6 ? 'font-bold text-amber-700 tabular-nums' : 'font-bold text-on-surface tabular-nums');
            }
        }

        this.syncTermometroFilterButtons();

        this._lastTermometroSnapshot = {
            periodoText,
            statusLabel,
            motivoStatus,
            entraram,
            fecharam,
            saldo,
            ritmoTxt,
            totalAbertas,
            slaCounts,
            pctSlaCumprido,
            concluidasNoPrazo,
            concluidasComSla,
            agingCounts,
            maisAntigaDias: Math.floor(maisAntigaDias),
            dataRef: agora.toLocaleDateString('pt-BR')
        };
    }

    _showSparklineTooltip(el) {
        const tooltip = document.getElementById('term-sparkline-tooltip');
        const wrapper = document.getElementById('term-sparkline-wrapper');
        if (!tooltip || !wrapper || !el) return;

        const day = el.dataset.sparkDay || '';
        const closed = Number(el.dataset.sparkClosed || 0);
        const opened = Number(el.dataset.sparkOpened || 0);

        const saldoDia = opened - closed;
        const saldoDiaHtml = saldoDia > 0
            ? `<div class="text-error-container font-semibold">Saldo: +${saldoDia} na fila</div>`
            : (saldoDia < 0
                ? `<div class="text-emerald-300 font-semibold">Saldo: ${saldoDia} na fila</div>`
                : `<div class="text-inverse-on-surface/80">Saldo: 0 (estável)</div>`);

        const hintAcao = (closed === 0 && opened > 0)
            ? 'Clique p/ filtrar abertas'
            : (closed > 0 ? 'Clique p/ filtrar concluídas' : 'Sem movimentação');

        tooltip.innerHTML = `
            <div class="font-bold text-white mb-0.5">${day}</div>
            <div class="flex items-center gap-1.5 text-emerald-300"><span class="w-2 h-2 rounded-[2px] bg-emerald-400"></span>${closed} concluída${closed === 1 ? '' : 's'}</div>
            <div class="flex items-center gap-1.5 text-inverse-on-surface"><span class="w-2.5 h-[2px] rounded-full bg-on-primary"></span>${opened} aberta${opened === 1 ? '' : 's'}</div>
            ${(closed > 0 || opened > 0) ? `<div class="mt-0.5">${saldoDiaHtml}</div>` : ''}
            <div class="text-[9px] text-inverse-on-surface/70 mt-0.5 pt-0.5 border-t border-outline/40">${hintAcao}</div>
        `;
        tooltip.classList.remove('hidden');

        // Posiciona centralizado na barra, mas sem vazar pelas laterais do container
        const wrapRect = wrapper.getBoundingClientRect();
        const barRect = el.getBoundingClientRect();
        const tipWidth = tooltip.offsetWidth || 120;
        let leftPx = (barRect.left - wrapRect.left) + (barRect.width / 2) - (tipWidth / 2);
        leftPx = Math.max(0, Math.min(leftPx, wrapRect.width - tipWidth));
        tooltip.style.left = `${leftPx}px`;
    }

    _hideSparklineTooltip() {
        const tooltip = document.getElementById('term-sparkline-tooltip');
        if (tooltip) tooltip.classList.add('hidden');
    }

    /**
     * Copia um boletim executivo completo da Iluminação Pública (WhatsApp / e-mail)
     * com comparativo, histórico diário, distribuição da fila, prioridades e top OSs críticas.
     */
    async copiarResumoTermometro() {
        const s = this._lastTermometroSnapshot;
        if (!s) return;

        const list = Array.isArray(this.chamadosList) ? this.chamadosList : [];
        const diasPeriodo = this.termometroPeriodoDias || 7;
        const agora = new Date();
        const agoraMs = agora.getTime();
        const horaRef = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

        const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
        const inicioPeriodo = new Date(inicioHoje.getTime());
        inicioPeriodo.setDate(inicioPeriodo.getDate() - (diasPeriodo - 1));
        const inicioPeriodoMs = inicioPeriodo.getTime();

        // Período anterior equivalente (para comparativo de tendência)
        const inicioAnterior = new Date(inicioPeriodo.getTime());
        inicioAnterior.setDate(inicioAnterior.getDate() - diasPeriodo);
        const inicioAnteriorMs = inicioAnterior.getTime();
        const fimAnteriorMs = inicioPeriodoMs - 1;

        let fecharamAnterior = 0;
        let entraramAnterior = 0;
        let somaTempoResolucaoMs = 0;
        let qtdComTempoResolucao = 0;
        let abertasViaria = 0;
        let abertasPraca = 0;
        let pendentesAprovacao = 0;
        const prioCriticasAbertas = { emergencia: 0, urgente: 0, alta: 0 };
        const problemasAbertosMap = new Map();
        const abertasDetalhadas = [];

        // Histórico diário (últimos 7 dias p/ Hoje e 7d; últimos 7 dias também p/ 30d para não ficar gigante)
        const diasHist = 7;
        const inicioHist = new Date(inicioHoje.getTime());
        inicioHist.setDate(inicioHist.getDate() - (diasHist - 1));
        const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
        const histMap = new Map();
        const histArr = [];
        const fmtKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        for (let i = 0; i < diasHist; i++) {
            const d = new Date(inicioHist.getTime());
            d.setDate(d.getDate() + i);
            const k = fmtKey(d);
            const lbl = `${diasSemana[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
            const entry = { key: k, label: lbl, fechadas: 0, abertas: 0 };
            histArr.push(entry);
            histMap.set(k, entry);
        }

        list.forEach(item => {
            const stNorm = String(item.normalizedStatus || item.status || '').toLowerCase().trim();
            const dAb = this._getDataLiberacaoValida(item);
            const dCon = stNorm === 'concluida' ? this._getDataConclusaoValida(item) : null;

            if (stNorm === 'pendente') pendentesAprovacao++;

            if (dAb && stNorm !== 'cancelada' && stNorm !== 'rejeitada') {
                const abMs = dAb.getTime();
                if (abMs >= inicioAnteriorMs && abMs <= fimAnteriorMs) entraramAnterior++;
                const h = histMap.get(fmtKey(dAb));
                if (h) h.abertas++;
            }

            if (dCon) {
                const conMs = dCon.getTime();
                if (conMs >= inicioAnteriorMs && conMs <= fimAnteriorMs) fecharamAnterior++;
                if (conMs >= inicioPeriodoMs && conMs <= agoraMs && dAb && conMs >= dAb.getTime()) {
                    somaTempoResolucaoMs += (conMs - dAb.getTime());
                    qtdComTempoResolucao++;
                }
                const h = histMap.get(fmtKey(dCon));
                if (h) h.fechadas++;
            }

            if (this._isAbertoContratada(item)) {
                const prot = String(item.protocolo || item.id || '').trim().toUpperCase();
                const isPraca = Boolean(
                    item.pracaNome ||
                    prot.startsWith('P') ||
                    String(item.tipoOs || '').toLowerCase().includes('pra')
                );
                if (isPraca) abertasPraca++;
                else abertasViaria++;

                const prio = String(item.prioridade || 'Normal').toLowerCase();
                if (prio.includes('emerg') || prio.includes('risco')) prioCriticasAbertas.emergencia++;
                else if (prio.includes('urg') || prio.includes('crit')) prioCriticasAbertas.urgente++;
                else if (prio.includes('alta')) prioCriticasAbertas.alta++;

                const probRaw = (window.ChamadoModel && typeof window.ChamadoModel.formatLocationText === 'function')
                    ? window.ChamadoModel.formatLocationText(item.problemaInicial || '')
                    : String(item.problemaInicial || '');
                const probClean = probRaw.split('\n')[0].trim();
                if (probClean && probClean.toLowerCase() !== 'não informado') {
                    problemasAbertosMap.set(probClean, (problemasAbertosMap.get(probClean) || 0) + 1);
                }

                const idadeDias = this._getIdadeDias(item, agoraMs);
                const slaRes = typeof item.calcularSLA === 'function' ? item.calcularSLA() : null;
                const fmtLoc = (v) => (window.ChamadoModel && typeof window.ChamadoModel.formatLocationText === 'function')
                    ? window.ChamadoModel.formatLocationText(v || '')
                    : String(v || '').trim();
                const pracaClean = fmtLoc(item.pracaNome).split('\n')[0].trim();
                const endClean = fmtLoc(item.endereco).split('\n')[0].trim();
                const plaqClean = fmtLoc(item.plaquetaInicial || item.plaquetaFinal).split('\n')[0].trim();
                const coordClean = fmtLoc(item.coordenadaInicial || item.coordenadaReparo || item.rawRow?.coordenada || '').split('\n')[0].trim();

                let localDisplay = '';
                if (pracaClean) {
                    localDisplay = pracaClean.length > 48 ? `${pracaClean.slice(0, 45)}...` : pracaClean;
                } else if (endClean) {
                    localDisplay = endClean.length > 48 ? `${endClean.slice(0, 45)}...` : endClean;
                } else if (coordClean) {
                    localDisplay = plaqClean ? `Plaq. ${plaqClean} · ${coordClean}` : `Coord.: ${coordClean}`;
                } else if (plaqClean) {
                    localDisplay = `Plaqueta ${plaqClean}`;
                } else {
                    localDisplay = 'Local não informado';
                }

                abertasDetalhadas.push({
                    protocolo: prot || 'S/N',
                    idadeDias,
                    atrasada: slaRes?.statusSla === 'atrasado',
                    slaLabel: slaRes?.label || '',
                    prioridade: item.prioridade || 'Normal',
                    local: localDisplay
                });
            }
        });

        // Tendência de entregas vs período anterior
        let tendenciaStr = '';
        if (fecharamAnterior > 0) {
            const diffPct = Math.round(((s.fecharam - fecharamAnterior) / fecharamAnterior) * 100);
            const sinal = diffPct > 0 ? `+${diffPct}%` : `${diffPct}%`;
            tendenciaStr = ` (${sinal} vs ${diasPeriodo === 1 ? 'ontem' : `${diasPeriodo}d ant.`}: ${fecharamAnterior})`;
        } else if (s.fecharam > 0) {
            tendenciaStr = ` (anterior: 0)`;
        }

        const entradaMedia = diasPeriodo === 1 ? s.entraram : (s.entraram / diasPeriodo);
        const ritmoDetalhe = diasPeriodo === 1
            ? `${s.fecharam} concluídas hoje vs ${s.entraram} entradas`
            : `${(s.fecharam / diasPeriodo).toFixed(1).replace('.', ',')} fech./dia vs ${entradaMedia.toFixed(1).replace('.', ',')} ab./dia`;

        // Tempo médio de resolução no período
        let tempoMedioStr = 'Sem entregas no período';
        if (qtdComTempoResolucao > 0) {
            const avgHoras = (somaTempoResolucaoMs / qtdComTempoResolucao) / (3600 * 1000);
            tempoMedioStr = avgHoras >= 24
                ? `${(avgHoras / 24).toFixed(1).replace('.', ',')} dias`
                : `${Math.round(avgHoras)}h`;
        }

        const emojiStatus = s.statusLabel === 'Crítico' ? '🔴' : (s.statusLabel === 'Atenção' ? '🟡' : '🟢');
        const saldoStr = s.saldo > 0 ? `+${s.saldo} (fila cresceu)` : (s.saldo < 0 ? `${s.saldo} (fila reduziu)` : '0 (estável)');
        const slaStr = s.pctSlaCumprido === null
            ? 'Sem entregas no período'
            : `${s.pctSlaCumprido}% (${s.concluidasNoPrazo}/${s.concluidasComSla})`;
        const pctOf = (v) => s.totalAbertas > 0 ? `${Math.round((v / s.totalAbertas) * 100)}%` : '0%';

        // Top 3 problemas em aberto
        const topProblemas = Array.from(problemasAbertosMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3);

        // Top 5 OSs mais críticas/antigas (prioriza vencidas, depois maior idade)
        const topCriticas = abertasDetalhadas
            .sort((a, b) => (Number(b.atrasada) - Number(a.atrasada)) || (b.idadeDias - a.idadeDias))
            .slice(0, 5);

        const linhas = [
            `📊 *BOLETIM — TERMÔMETRO DA ILUMINAÇÃO PÚBLICA*`,
            `📅 ${s.dataRef} às ${horaRef} · Janela: *${s.periodoText}*`,
            `📌 Status Geral: ${emojiStatus} *${s.statusLabel}* — ${s.motivoStatus}`,
            ``,
            `⚖️ *BALANÇO DA FILA (${s.periodoText})*`,
            `• Entraram: *${s.entraram}* OSs${entraramAnterior > 0 ? ` (anterior: ${entraramAnterior})` : ''}`,
            `• Concluídas: *${s.fecharam}* OSs${tendenciaStr}`,
            `• Saldo líquido: *${saldoStr}*`,
            `• Ritmo médio: ${ritmoDetalhe}`,
            `• Tempo médio de resolução: *${tempoMedioStr}*`,
            `• SLA cumprido nas concluídas: *${slaStr}*`,
            ``,
            `🚦 *FILA EM ABERTO AGORA (${s.totalAbertas} OSs)*`,
            `• 🔴 Vencidas: *${s.slaCounts.atrasado}* (${pctOf(s.slaCounts.atrasado)})`,
            `• 🟠 Vencendo / Críticas: *${s.slaCounts.alerta}* (${pctOf(s.slaCounts.alerta)})`,
            `• 🟢 No prazo: *${s.slaCounts.ok}* (${pctOf(s.slaCounts.ok)})`,
            `• Tipo: Via Pública *${abertasViaria}* | Praça *${abertasPraca}*${pendentesAprovacao > 0 ? ` | Pendentes aprov.: *${pendentesAprovacao}*` : ''}`,
            `• Idade: 0–2d (*${s.agingCounts['0-2']}*) · 3–5d (*${s.agingCounts['3-5']}*) · 6–10d (*${s.agingCounts['6-10']}*) · +10d (*${s.agingCounts['10plus']}*)`,
            `• OS mais antiga: *${s.totalAbertas === 0 ? 'Fila zerada' : `${s.maisAntigaDias} dia(s)`}*`
        ];

        const totalPrioAlta = prioCriticasAbertas.emergencia + prioCriticasAbertas.urgente + prioCriticasAbertas.alta;
        if (totalPrioAlta > 0) {
            const partesPrio = [];
            if (prioCriticasAbertas.emergencia > 0) partesPrio.push(`Emergência: ${prioCriticasAbertas.emergencia}`);
            if (prioCriticasAbertas.urgente > 0) partesPrio.push(`Urgente: ${prioCriticasAbertas.urgente}`);
            if (prioCriticasAbertas.alta > 0) partesPrio.push(`Alta: ${prioCriticasAbertas.alta}`);
            linhas.push(`• ⚡ Prioritárias em aberto: ${partesPrio.join(' · ')}`);
        }

        if (topProblemas.length > 0) {
            linhas.push(``);
            linhas.push(`🔧 *PRINCIPAIS PROBLEMAS EM ABERTO*`);
            topProblemas.forEach(([prob, qtd]) => {
                linhas.push(`• ${prob}: *${qtd}*`);
            });
        }

        linhas.push(``);
        linhas.push(`📆 *MOVIMENTAÇÃO DIÁRIA (ÚLTIMOS 7 DIAS)*`);
        histArr.forEach(h => {
            const dif = h.abertas - h.fechadas;
            const difTxt = dif > 0 ? `+${dif}` : `${dif}`;
            const alertaDia = h.fechadas === 0 && h.abertas > 0 ? ' ⚠️' : '';
            linhas.push(`• ${h.label}: ${h.fechadas} fech. | ${h.abertas} ab. (${difTxt})${alertaDia}`);
        });

        if (topCriticas.length > 0) {
            linhas.push(``);
            linhas.push(`🚨 *TOP ${topCriticas.length} OSs MAIS CRÍTICAS EM ABERTO*`);
            topCriticas.forEach((c, idx) => {
                const diasInt = Math.floor(c.idadeDias);
                const tagSla = c.slaLabel ? ` · ${c.slaLabel}` : ` · ${diasInt}d`;
                linhas.push(`${idx + 1}. *${c.protocolo}* (${c.prioridade}${tagSla}) — ${c.local}`);
            });
        }

        const texto = linhas.join('\n');

        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(texto);
            } else {
                const ta = document.createElement('textarea');
                ta.value = texto;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                ta.remove();
            }

            const btn = document.getElementById('btn-termometro-copiar');
            if (btn) {
                const original = btn.innerHTML;
                btn.innerHTML = `<span class="material-symbols-outlined text-[15px] text-emerald-600">check</span><span class="hidden sm:inline text-emerald-700">Copiado!</span>`;
                setTimeout(() => { btn.innerHTML = original; }, 2000);
            }
        } catch (err) {
            console.warn('⚠️ Falha ao copiar resumo do Termômetro:', err);
        }
    }

    /**
     * Renders filtered chamados into table tbody
     */
    renderTable() {
        const tbodyMain = document.querySelector('#os-table tbody');
        if (window.prorrogacoesController) {
            if (!window.isManutentorView) {
                window.prorrogacoesController.carregarTabelaGestor();
            } else {
                window.prorrogacoesController.carregarStatusManutentor();
            }
        }
        const tbodyPendentes = document.querySelector('#pendentes-os-table tbody');
        const containerPendentes = document.getElementById('container-pendentes-aprovacao');
        const noResultsRowMain = document.getElementById('no-audit-results');
        const noResultsRowPendentes = document.getElementById('no-pendentes-results');

        if (!tbodyMain && !tbodyPendentes) return;

        const termFilterActive = this.activeFilters.termometroFilter;
        const effectiveMainFilters = (termFilterActive && (termFilterActive.type === 'balanco' || termFilterActive.type === 'dia'))
            ? { ...this.activeFilters, status: ['all'] }
            : this.activeFilters;
        const mainFilterRes = typeof this.service.filterChamadosWithMeta === 'function'
            ? this.service.filterChamadosWithMeta(this.chamadosList, effectiveMainFilters)
            : { items: this.service.filterChamados(this.chamadosList, effectiveMainFilters), metaMap: new Map(), bypassColumnStatus: false, isSmartActive: false };
        const filteredList = termFilterActive
            ? mainFilterRes.items.filter(item => this._matchesTermometroFilter(item, termFilterActive))
            : mainFilterRes.items;
        const effectiveFilterRes = termFilterActive
            ? { ...mainFilterRes, items: filteredList }
            : mainFilterRes;

        // Separate pending items matching current filters (ignoring the status filter of the main table)
        const pendentesFilters = { ...this.activeFilters, status: ['all'] };
        const pendentesFilterRes = typeof this.service.filterChamadosWithMeta === 'function'
            ? this.service.filterChamadosWithMeta(this.chamadosList, pendentesFilters)
            : { items: this.service.filterChamados(this.chamadosList, pendentesFilters), metaMap: new Map() };
        const pendentesList = pendentesFilterRes.items.filter(item => item.normalizedStatus === 'pendente');

        // Check if system has any pending approval records
        const hasAnyPendingInSystem = (this.chamadosList || []).some(item => item.normalizedStatus === 'pendente');

        // Dynamically toggle Pendentes section visibility: visible ONLY when there is at least one pending OS
        const badgePendentes = document.getElementById('badge-count-pendentes');
        if (badgePendentes) {
            badgePendentes.textContent = String((pendentesList || []).length);
        }

        if (containerPendentes) {
            if (hasAnyPendingInSystem && pendentesList.length > 0) {
                containerPendentes.classList.remove('hidden');
            } else {
                containerPendentes.classList.add('hidden');
            }
        }

        this.pendentesList = pendentesList;

        const labelBtnMapaPendentes = document.getElementById('label-btn-mapa-pendentes');
        if (labelBtnMapaPendentes) {
            labelBtnMapaPendentes.textContent = pendentesList.length > 0 ? `Ver no Mapa (${pendentesList.length})` : 'Ver no Mapa';
        }

        // 1. Render Pendentes Table
        if (tbodyPendentes) {
            Array.from(tbodyPendentes.querySelectorAll('tr')).forEach(tr => {
                if (tr.id !== 'no-pendentes-results') tr.remove();
            });

            if (pendentesList.length === 0) {
                if (noResultsRowPendentes) noResultsRowPendentes.classList.remove('hidden');
            } else {
                if (noResultsRowPendentes) noResultsRowPendentes.classList.add('hidden');
                const fragmentPendentes = document.createDocumentFragment();
                pendentesList.forEach(item => {
                    const mMeta = pendentesFilterRes.metaMap ? pendentesFilterRes.metaMap.get(item.protocolo || item.id) : null;
                    const tr = this.createRowElement(item, true, mMeta);
                    fragmentPendentes.appendChild(tr);
                });
                tbodyPendentes.appendChild(fragmentPendentes);
            }
        }

        // 2. Render Main OS Table (Ordens de Serviço Recentes)
        if (tbodyMain) {
            Array.from(tbodyMain.querySelectorAll('tr')).forEach(tr => {
                if (tr.id !== 'no-audit-results') tr.remove();
            });

            if (filteredList.length === 0) {
                if (noResultsRowMain) noResultsRowMain.classList.remove('hidden');
            } else {
                if (noResultsRowMain) noResultsRowMain.classList.add('hidden');
                const fragmentMain = document.createDocumentFragment();
                filteredList.forEach(item => {
                    const mMeta = mainFilterRes.metaMap ? mainFilterRes.metaMap.get(item.protocolo || item.id) : null;
                    const tr = this.createRowElement(item, false, mMeta);
                    fragmentMain.appendChild(tr);
                });
                tbodyMain.appendChild(fragmentMain);
            }
        }

        this.updateSmartFilterSummary(effectiveFilterRes, pendentesList);

        if (typeof window.atualizarContadorSelecaoRotaPainel === 'function') {
            window.atualizarContadorSelecaoRotaPainel();
        }

        window.MobileTableCards?.enhanceAndSync?.('os-table');
        window.MobileTableCards?.enhanceAndSync?.('pendentes-os-table');
    }

    /**
     * Updates the live transparent filter summary banner and smart empty state
     */
    updateSmartFilterSummary(filterRes, pendentesList = []) {
        const engine = window.SmartSearchEngine;
        const summaryEl = document.getElementById('smart-filter-summary');
        const smart = this.activeFilters.smartSearch || { activeMode: 'auto', liveText: '', chips: [], includeAllStatuses: true };
        const hasChips = Array.isArray(smart.chips) && smart.chips.length > 0;
        const hasLive = Boolean(smart.liveText && smart.liveText.trim());
        const hasProtocolPrefix = Boolean(this.activeFilters.protocolPrefix);
        const hasProtocolCol = Boolean(this.activeFilters.protocol && this.activeFilters.protocol.trim());
        const hasDateCol = typeof this.activeFilters.datePredicate === 'function';
        const hasProbCol = Array.isArray(this.activeFilters.problem) && !this.activeFilters.problem.includes('all');
        const termFilter = this.activeFilters.termometroFilter;
        const hasTermFilter = Boolean(termFilter && termFilter.type && termFilter.value);

        const shouldShow = Boolean(filterRes.isSmartActive || hasProtocolPrefix || hasProtocolCol || hasDateCol || hasProbCol || hasTermFilter);

        const activeDescriptions = [];
        if (engine) {
            (smart.chips || []).forEach(c => {
                const m = engine.MODES[c.mode] || engine.MODES.auto;
                activeDescriptions.push(`${m.shortLabel}: ${c.label}`);
            });
            if (hasLive) {
                const intent = engine.detectQueryIntent(smart.liveText, smart.activeMode);
                const modeTitle = intent.detectedMode && engine.MODES[intent.detectedMode]
                    ? engine.MODES[intent.detectedMode].shortLabel
                    : 'Geral';
                activeDescriptions.push(`${modeTitle}: "${smart.liveText.trim()}"`);
            }
        }
        if (hasProtocolPrefix) activeDescriptions.push(`Tipo: ${this.activeFilters.protocolPrefix === 'P' ? 'Praça (P)' : 'Viária (I)'}`);
        if (hasProtocolCol) activeDescriptions.push(`Col. Protocolo: "${this.activeFilters.protocol.trim()}"`);
        if (hasDateCol) activeDescriptions.push('Col. Data ativa');
        if (hasProbCol) activeDescriptions.push(`Col. Problema (${this.activeFilters.problem.length})`);
        if (hasTermFilter) activeDescriptions.push(termFilter.label || 'Filtro do Termômetro');

        if (summaryEl) {
            if (!shouldShow) {
                summaryEl.classList.add('hidden');
                summaryEl.innerHTML = '';
            } else {
                summaryEl.classList.remove('hidden');
                const badgesHtml = [];

                if (engine) {
                    (smart.chips || []).forEach(c => {
                        const m = engine.MODES[c.mode] || engine.MODES.auto;
                        const prefixLabel = c.mode === 'auto' ? 'Filtro' : m.shortLabel;
                        badgesHtml.push(`
                            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${m.chipClass}">
                                <span class="material-symbols-outlined text-[13px]">${m.icon}</span>
                                <span class="opacity-75">${prefixLabel}:</span>
                                <span class="font-bold">${engine.escapeHtml(c.label)}</span>
                                <button type="button" onclick="window.smartSearchBar?.removeChip('${c.id}')" class="ml-0.5 hover:bg-black/10 rounded cursor-pointer flex items-center" title="Remover este filtro">
                                    <span class="material-symbols-outlined text-[13px]">close</span>
                                </button>
                            </span>
                        `);
                    });

                    if (hasLive) {
                        const intent = engine.detectQueryIntent(smart.liveText, smart.activeMode);
                        const modeTitle = intent.detectedMode && engine.MODES[intent.detectedMode]
                            ? engine.MODES[intent.detectedMode].shortLabel
                            : 'Auto';
                        badgesHtml.push(`
                            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${intent.pillClass}">
                                <span class="material-symbols-outlined text-[13px]">${intent.icon}</span>
                                <span>${engine.escapeHtml(modeTitle)}:</span>
                                <span class="font-bold">"${engine.escapeHtml(smart.liveText.trim())}"</span>
                            </span>
                        `);
                    }
                }

                if (hasProtocolPrefix) {
                    badgesHtml.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-indigo-50 text-indigo-800 border-indigo-200">Tipo: ${this.activeFilters.protocolPrefix === 'P' ? 'Praça (P)' : 'Viária (I)'}</span>`);
                }
                if (hasProtocolCol) {
                    badgesHtml.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-indigo-50 text-indigo-800 border-indigo-200">Col. Protocolo: "${engine ? engine.escapeHtml(this.activeFilters.protocol.trim()) : this.activeFilters.protocol.trim()}"</span>`);
                }
                if (hasDateCol) {
                    badgesHtml.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-teal-50 text-teal-800 border-teal-200">Filtro de Data (coluna)</span>`);
                }
                if (hasProbCol) {
                    badgesHtml.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-amber-50 text-amber-800 border-amber-200">Problema (coluna)</span>`);
                }
                if (hasTermFilter) {
                    const termBadgeClass = termFilter.value === 'atrasado' || termFilter.value === '10plus'
                        ? 'bg-error-container/50 text-on-error-container border-error/25'
                        : (termFilter.value === 'alerta' || termFilter.value === '6-10'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : (termFilter.value === 'entraram'
                                ? 'bg-surface-container-low text-on-surface border-outline-variant'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'));
                    const termLabelSafe = engine ? engine.escapeHtml(termFilter.label || 'Termômetro') : (termFilter.label || 'Termômetro');
                    badgesHtml.push(`
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${termBadgeClass}">
                            <span class="material-symbols-outlined text-[13px]">device_thermostat</span>
                            <span class="font-bold">${termLabelSafe}</span>
                            <button type="button" onclick="window.osController?.clearTermometroFilter()" class="ml-0.5 hover:bg-black/10 rounded cursor-pointer flex items-center" title="Remover filtro do Termômetro">
                                <span class="material-symbols-outlined text-[13px]">close</span>
                            </button>
                        </span>
                    `);
                }

        const hasExplicitStatusChip = hasChips && smart.chips.some(c =>
            c.mode === 'status' ||
            (c.mode === 'auto' && engine && typeof engine.extractCompositeClauses === 'function' && engine.extractCompositeClauses(c.value).hasStatusClause)
        );
                const intentLive = (hasLive && engine) ? engine.detectQueryIntent(smart.liveText, smart.activeMode) : null;
                const isDirectStatusLive = Boolean(intentLive && intentLive.detectedMode === 'status');
                const showAllStatusToggle = filterRes.isSmartActive && !hasExplicitStatusChip && !isDirectStatusLive;
                const allStatusToggleHtml = showAllStatusToggle ? `
                    <button type="button" onclick="window.smartSearchBar?.toggleIncludeAllStatuses()" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${filterRes.bypassColumnStatus ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' : 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:bg-surface-container-high'}" title="Clique para alternar entre incluir concluídas/canceladas ou respeitar apenas os status marcados na coluna">
                        <span class="material-symbols-outlined text-[13px]">${filterRes.bypassColumnStatus ? 'lock_open' : 'lock'}</span>
                        <span>${filterRes.bypassColumnStatus ? 'Incluindo concluídas/canceladas' : 'Somente status da coluna'}</span>
                    </button>
                ` : '';

                const countMain = filterRes.items ? filterRes.items.length : 0;
                const countPend = Array.isArray(pendentesList) ? pendentesList.length : 0;
                const countText = countPend > 0
                    ? `${countMain} OS + ${countPend} pendente${countPend > 1 ? 's' : ''}`
                    : `${countMain} OS encontrada${countMain === 1 ? '' : 's'}`;

                const routeSelectBtnHtml = (countMain > 0 && typeof window.toggleModoRotaPainel === 'function' && typeof window.toggleSelecionarTodasRotaPainel === 'function') ? `
                    <button type="button" onclick="window.osController?.selectFilteredForRoute()" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer" title="Ativar Modo Rota e selecionar todas as OS filtradas">
                        <span class="material-symbols-outlined text-[13px]">route</span>
                        <span>Selecionar p/ Rota</span>
                    </button>
                ` : '';

                summaryEl.innerHTML = `
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span class="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-secondary shrink-0">
                                <span class="material-symbols-outlined text-[15px]">filter_alt</span>
                                <span>Filtrando:</span>
                            </span>
                            ${badgesHtml.join('')}
                            ${allStatusToggleHtml}
                        </div>
                        <div class="flex items-center gap-2 shrink-0">
                            ${routeSelectBtnHtml}
                            <span class="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface text-[11px] font-bold">${countText}</span>
                            <button type="button" onclick="if(window.smartSearchBar)window.smartSearchBar.clear(); if(typeof window.clearAllFilters==='function')window.clearAllFilters();" class="text-[11px] font-semibold text-error hover:underline cursor-pointer">Limpar</button>
                        </div>
                    </div>
                `;
            }
        }

        // Update Smart Empty State message (#no-audit-results)
        const emptyRow = document.getElementById('no-audit-results');
        if (emptyRow && filterRes.items && filterRes.items.length === 0) {
            const msgSpan = emptyRow.querySelector('#no-audit-results-msg') || emptyRow.querySelector('span.text-xs');
            const detailEl = emptyRow.querySelector('#no-audit-results-detail');
            if (msgSpan && activeDescriptions.length > 0) {
                msgSpan.textContent = 'Nenhuma ordem de serviço encontrada para os filtros ativos:';
            } else if (msgSpan) {
                msgSpan.textContent = 'Nenhuma ordem de serviço encontrada para os filtros selecionados.';
            }
            if (detailEl) {
                if (activeDescriptions.length > 0 && engine) {
                    detailEl.classList.remove('hidden');
                    detailEl.innerHTML = activeDescriptions.map(d =>
                        `<span class="px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant/60 text-[11px] font-semibold text-on-surface">${engine.escapeHtml(d)}</span>`
                    ).join('');
                } else {
                    detailEl.classList.add('hidden');
                    detailEl.innerHTML = '';
                }
            }
            const includeConclBtn = emptyRow.querySelector('#no-audit-include-concluidas-btn');
            if (includeConclBtn) {
                const canInclude = filterRes.isSmartActive && !filterRes.bypassColumnStatus;
                includeConclBtn.classList.toggle('hidden', !canInclude);
            }
        }
    }

    /**
     * Creates a HTMLTableRowElement for a ChamadoModel entity
     */
    createRowElement(item, isPendentesTable = false, matchMeta = null) {
        const engine = window.SmartSearchEngine;
        const hlTerms = (matchMeta && matchMeta.highlightTermsByField) ? matchMeta.highlightTermsByField : {};
        const hl = (text, field) => {
            const terms = hlTerms[field];
            if (engine && Array.isArray(terms) && terms.length > 0) {
                return engine.highlightText(text, terms);
            }
            return engine ? engine.escapeHtml(text) : String(text || '');
        };
        const tr = document.createElement('tr');
        const isCancelada = item.normalizedStatus === 'cancelada';
        const isRejeitada = item.normalizedStatus === 'rejeitada';
        const isConcluida = item.normalizedStatus === 'concluida';
        const isPendente = item.normalizedStatus === 'pendente';
        const isBloqueada = item.normalizedStatus === 'bloqueada';
        const isEmAndamento = item.normalizedStatus === 'em_andamento';
        const isAberto = item.normalizedStatus === 'aberto';

        tr.className = `border-b border-outline-variant hover:bg-surface-container-low transition-colors duration-150 cursor-pointer relative bg-surface-container-lowest align-middle ${(isCancelada || isRejeitada) ? 'opacity-70' : ''}`;
        const targetId = item.protocolo || item.id || '';
        tr.setAttribute('data-id', targetId);
        tr.setAttribute('onclick', `window.abrirDetalhesOSModal('${targetId}')`);

        // Checkbox para Rota no Mapa
        const isModoRotaAtivo = Boolean(window.modoSelecaoRotaPainel);
        const isChecked = Boolean(window.selectedOSsParaRotaPainel && window.selectedOSsParaRotaPainel.has(item.protocolo || item.id));

        const rawCoord = item.coordenadaReparo || item.coordenadaInicial;
        const coordPair = window.ChamadoModel ? window.ChamadoModel.formatCoordPair(rawCoord) : { lat: 0, lng: 0 };
        let lat = (coordPair && coordPair.lat !== '--') ? parseFloat(coordPair.lat) : 0;
        let lng = (coordPair && coordPair.lng !== '--') ? parseFloat(coordPair.lng) : 0;

        if ((!lat || !lng) && item.pontos && item.pontos.length > 0) {
            const p0 = item.pontos[0];
            if (p0.lat && p0.lng) {
                lat = parseFloat(p0.lat);
                lng = parseFloat(p0.lng);
            } else if (p0.coordenada) {
                const cp = window.ChamadoModel ? window.ChamadoModel.formatCoordPair(p0.coordenada) : null;
                if (cp && cp.lat !== '--') {
                    lat = parseFloat(cp.lat);
                    lng = parseFloat(cp.lng);
                }
            }
        }

        const firstAddr = (item.addressPointsIniciais && item.addressPointsIniciais[0]) ? item.addressPointsIniciais[0].replace(/"/g, '&quot;') : (item.endereco || '').replace(/"/g, '&quot;');
        const safeTecnico = (item.tecnico || item.operadorFinalizacao || item.operador || '').replace(/"/g, '&quot;');
        const safeProb = (item.problemaEncontrado || item.problemaInicial || '').replace(/"/g, '&quot;');
        const safePlaq = (item.plaquetaFinal || item.plaquetaInicial || item.plaqueta || '').replace(/"/g, '&quot;');
        const dataOS = (item.formattedDateConclusaoShort || item.formattedDateShort || '').replace(/"/g, '&quot;');
        const safeStatus = (item.statusBadgeLabel || item.status || '').replace(/"/g, '&quot;');
        const safePrioridade = (item.prioridade || 'Normal').replace(/"/g, '&quot;');

        const tdCheckbox = document.createElement('td');
        tdCheckbox.className = `td-checkbox-rota ${isModoRotaAtivo ? '' : 'hidden'} py-3 px-2 text-center align-middle`;
        tdCheckbox.setAttribute('onclick', 'event.stopPropagation()');
        tdCheckbox.innerHTML = `
            <input type="checkbox" class="chk-item-rota-painel w-4 h-4 text-emerald-600 rounded border-outline-variant focus:ring-emerald-500 cursor-pointer"
                ${isChecked ? 'checked' : ''}
                data-id="${item.id}"
                data-protocolo="${item.protocolo}"
                data-lat="${lat || 0}"
                data-lng="${lng || 0}"
                data-endereco="${firstAddr}"
                data-tecnico="${safeTecnico}"
                data-problema="${safeProb}"
                data-plaqueta="${safePlaq}"
                data-data="${dataOS}"
                data-status="${safeStatus}"
                data-prioridade="${safePrioridade}"
                onchange="window.toggleItemRotaPainel(this, event)" />
        `;

        // Protocolo
        const tdProtocolo = document.createElement('td');
        tdProtocolo.className = 'py-3 px-5 font-medium whitespace-nowrap truncate align-middle';
        const protHtml = hl(item.protocolo, 'protocolo');
        if (item.isDireto) {
            const tecNome = item.operadorFinalizacao || item.operador || 'Não informado';
            const emgBadgeHtml = hl('Emergencial', 'protocolo');
            const tecHtml = hl(tecNome, 'tecnico');
            tdProtocolo.innerHTML = `
                <div class="flex flex-col gap-0.5 max-w-full overflow-hidden">
                    <span class="font-mono font-bold text-amber-900 truncate" title="${item.protocolo}">${protHtml}</span>
                    <span class="inline-flex items-center gap-1 bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded text-[10px] font-bold max-w-full truncate border border-amber-200">
                        <span class="material-symbols-outlined text-[11px] text-amber-600 shrink-0">electric_bolt</span>
                        <span class="truncate">${emgBadgeHtml} (${tecHtml})</span>
                    </span>
                </div>
            `;
        } else {
            tdProtocolo.innerHTML = `<span title="${item.protocolo}">${protHtml}</span>`;
        }

        // Data de Liberação (início do SLA) & Indicador de SLA Contratual
        const tdData = document.createElement('td');
        tdData.className = 'py-3 px-5 text-on-surface-variant whitespace-nowrap truncate align-middle';
        const dAbObj = this._getDataAberturaValida(item);
        const dLibObj = this._getDataLiberacaoValida(item);
        if (dAbObj) tdData.dataset.aberturaIso = dAbObj.toISOString();
        if (dLibObj) tdData.dataset.liberacaoIso = dLibObj.toISOString();

        const isRetidaSemLiberacao = (isPendente || isBloqueada) && !dLibObj;
        const dataDisplayShort = isRetidaSemLiberacao
            ? item.formattedDateShort
            : (item.formattedDateLiberacaoShort && item.formattedDateLiberacaoShort !== '--/--'
                ? item.formattedDateLiberacaoShort
                : item.formattedDateShort);
        const dataShortHtml = hl(dataDisplayShort, 'data');
        const dataTitle = isRetidaSemLiberacao
            ? (dAbObj ? `Aberta em ${dAbObj.toLocaleString('pt-BR')} (aguardando liberação para a empresa)` : '')
            : (dLibObj ? `Liberada para a empresa em ${dLibObj.toLocaleString('pt-BR')}` : '');
        const showConclDateHint = isConcluida && item.dataConclusao && matchMeta && Array.isArray(matchMeta.matchedFields) && matchMeta.matchedFields.includes('data');
        const conclDateHintHtml = showConclDateHint
            ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200" title="Data de conclusão">Concl. ${item.formattedDateConclusaoShort}</span>`
            : '';

        const sla = item.calcularSLA ? item.calcularSLA() : null;
        if (sla && !isCancelada && !isRejeitada) {
            const slaLabelHtml = hl(sla.label, 'sla');
            const slaIcon = sla.statusSla === 'pausado'
                ? (isBloqueada ? 'lock_clock' : 'hourglass_empty')
                : (sla.statusSla === 'atrasado' || sla.statusSla === 'critico' ? 'warning' : 'timer');
            const slaTitle = sla.statusSla === 'pausado'
                ? (isBloqueada ? 'OS bloqueada — prazo contratual pausado' : 'Aguardando aprovação/liberação para início do prazo')
                : `Vencimento estimado: ${sla.dataLimite ? sla.dataLimite.toLocaleDateString('pt-BR') : '--'}`;
            tdData.innerHTML = `
                <div class="flex flex-col gap-1 items-center">
                    <span class="font-medium text-on-surface-variant" title="${dataTitle}">${dataShortHtml}</span>
                    ${conclDateHintHtml}
                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 ${sla.badgeClass}" title="${slaTitle}">
                        <span class="material-symbols-outlined text-[11px]">${slaIcon}</span>
                        <span>${slaLabelHtml}</span>
                    </span>
                </div>
            `;
        } else {
            tdData.innerHTML = conclDateHintHtml
                ? `<div class="flex flex-col gap-1 items-center"><span title="${dataTitle}">${dataShortHtml}</span>${conclDateHintHtml}</div>`
                : `<span title="${dataTitle}">${dataShortHtml}</span>`;
        }

        // Endereço / Pontos
        const tdEndereco = document.createElement('td');
        tdEndereco.className = 'py-3 px-5 align-middle';

        // Se for OS de praça, exibe o nome da praça com link para o mapa na cor padrão
        if (item.isPraca) {
            const pracaNome = item.pracaNome || item.bairro || item.endereco || 'Praça Pública';
            tdEndereco.innerHTML = `
                <button onclick="window.abrirMapaPonto('${item.id}', 0, event)" class="inline-flex items-start gap-1.5 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors w-full min-w-0" title="Clique para abrir a localização no mapa Mapbox">
                    <span class="material-symbols-outlined text-[18px] text-secondary group-hover/loc:scale-110 transition-transform flex-shrink-0 mt-0.5">location_on</span>
                    <span class="font-medium whitespace-normal break-words group-hover/loc:underline" title="${pracaNome}">${hl(pracaNome, 'endereco')}</span>
                </button>
            `;
        } else {
            const points = item.addressPointsIniciais;

            if (points.length > 1) {
                tdEndereco.innerHTML = `
                    <div class="flex flex-col gap-1 w-full">
                        <div class="flex items-start gap-2 w-full">
                            <button onclick="window.abrirMapaPonto('${item.id}', 0, event)" class="inline-flex items-start gap-1.5 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors flex-1 min-w-0" title="Clique para abrir no mapa Mapbox">
                                <span class="material-symbols-outlined text-[18px] text-secondary group-hover/loc:scale-110 transition-transform flex-shrink-0 mt-0.5">location_on</span>
                                <span class="font-medium whitespace-normal break-words group-hover/loc:underline" title="${points[0]}">${hl(points[0], 'endereco')}</span>
                            </button>
                            <button class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-label-sm font-semibold bg-secondary/10 text-secondary hover:bg-secondary/20 transition-all cursor-pointer active:scale-95 flex-shrink-0 mt-0.5" onclick="window.toggleInlinePoints(this, ${points.length - 1}, event)" title="Expandir/Recolher pontos">
                                <span class="btn-text">+${points.length - 1}</span>
                                <span class="material-symbols-outlined text-[14px] btn-icon">expand_more</span>
                            </button>
                        </div>
                        <div class="extra-points hidden flex-col gap-1 font-medium text-on-surface mt-1 w-full">
                            ${points.slice(1).map((p, idx) => `
                                <button onclick="window.abrirMapaPonto('${item.protocolo || item.id}', ${idx + 1}, event)" class="inline-flex items-start gap-1.5 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors w-full min-w-0" title="Clique para abrir no mapa Mapbox">
                                    <span class="material-symbols-outlined text-[16px] text-secondary/80 group-hover/loc:scale-110 transition-transform flex-shrink-0 mt-0.5">location_on</span>
                                    <span class="font-medium whitespace-normal break-words group-hover/loc:underline" title="${p}">${hl(p, 'endereco')}</span>
                                </button>
                            `).join('')}
                        </div>
                    </div>
                `;
            } else {
                const pointText = points[0] || 'Endereço não informado';
                tdEndereco.innerHTML = `
                    <button onclick="window.abrirMapaPonto('${item.protocolo || item.id}', 0, event)" class="inline-flex items-start gap-1.5 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors w-full min-w-0" title="Clique para abrir no mapa Mapbox">
                        <span class="material-symbols-outlined text-[18px] text-secondary group-hover/loc:scale-110 transition-transform flex-shrink-0 mt-0.5">location_on</span>
                        <span class="font-medium whitespace-normal break-words group-hover/loc:underline" title="${pointText}">${hl(pointText, 'endereco')}</span>
                    </button>
                `;
            }
        }

        // Detectar modo manutentor
        let isManutentorRole = false;
        if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
            const role = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
            if (role === 'manutentor') isManutentorRole = true;
        }

        const sidebar = document.querySelector('app-sidebar');
        const isSidebarManutentor = sidebar && (
            sidebar.getAttribute('mode') === 'manutentor' ||
            sidebar.getAttribute('active') === 'painel-manutentor'
        );

        const isManutentorView = Boolean(window.isManutentorView) ||
                                 Boolean(isSidebarManutentor) ||
                                 (document.body && document.body.classList.contains('manutentor-view')) ||
                                 decodeURIComponent(window.location.pathname || '').toLowerCase().includes('manutentor') ||
                                 window.location.href.toLowerCase().includes('manutentor') ||
                                 isManutentorRole;

        // Problema Select / Badge
        const tdProblema = document.createElement('td');
        tdProblema.className = 'py-3 px-5 whitespace-nowrap truncate align-middle';
        
        const probVal = item.problemSelectValue;
        
        if (isManutentorView) {
            const problemLabels = {
                'lampada-queimada': 'Lâmpada Queimada',
                'acesa-dia': 'Acesa Dia',
                'lampada-quebrada': 'Lâmpada Quebrada',
                'outro': 'Outro'
            };
            let selectBgColor = 'bg-surface-container-high text-on-surface-variant';
            if (probVal === 'lampada-queimada') selectBgColor = 'bg-warning-container text-on-warning-container';
            if (probVal === 'acesa-dia') selectBgColor = 'bg-secondary-fixed text-on-secondary-fixed-variant';
            if (probVal === 'lampada-quebrada') selectBgColor = 'bg-orange-100 text-orange-800';

            const problemText = problemLabels[probVal] || item.problemaInicial || 'Outro';
            const probHighlightRing = (hlTerms.problema && hlTerms.problema.length > 0) ? 'ring-2 ring-amber-400/80' : '';

            tdProblema.innerHTML = `
                <span class="px-3 py-1.5 rounded-full text-label-sm font-label-sm font-semibold inline-block text-center w-[160px] max-w-full truncate ${selectBgColor} ${probHighlightRing}">
                    ${hl(problemText, 'problema')}
                </span>
            `;
        } else {
            const selectDisabled = isConcluida ? 'disabled cursor-not-allowed pointer-events-none opacity-50' : 'cursor-pointer';
            
            let selectBgColor = 'bg-surface-container-high text-on-surface-variant';
            if (probVal === 'lampada-queimada') selectBgColor = 'bg-warning-container text-on-warning-container';
            if (probVal === 'acesa-dia') selectBgColor = 'bg-secondary-fixed text-on-secondary-fixed-variant';
            if (probVal === 'lampada-quebrada') selectBgColor = 'bg-orange-100 text-orange-800';
            const probHighlightRing = (hlTerms.problema && hlTerms.problema.length > 0) ? 'ring-2 ring-amber-400/80 rounded-full' : '';

            tdProblema.innerHTML = `
                <div class="relative inline-block w-[160px] max-w-full ${probHighlightRing}" onclick="event.stopPropagation()">
                    <select ${isConcluida ? 'disabled' : ''} class="w-full appearance-none [background-image:none] bg-none border-0 px-3 py-1.5 rounded-full text-label-sm font-label-sm font-semibold outline-none focus:ring-0 text-center pr-6 transition-colors problem-select ${selectBgColor} ${selectDisabled}" onchange="window.osController.handleProblemChange('${item.protocolo || item.id}', this)">
                        <option value="lampada-queimada" ${probVal === 'lampada-queimada' ? 'selected' : ''}>Lâmpada Queimada</option>
                        <option value="acesa-dia" ${probVal === 'acesa-dia' ? 'selected' : ''}>Acesa Dia</option>
                        <option value="lampada-quebrada" ${probVal === 'lampada-quebrada' ? 'selected' : ''}>Lâmpada Quebrada</option>
                        <option value="outro" ${probVal === 'outro' ? 'selected' : ''}>Outro</option>
                    </select>
                    <span class="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-[16px] text-current opacity-70">arrow_drop_down</span>
                </div>
            `;
        }

        // Status / Motivo Column
        const tdStatus = document.createElement('td');

        if (isPendentesTable) {
            const hasMotivo = Boolean(item.motivoAprovacao);

            if (hasMotivo) {
                tdStatus.className = 'py-2 px-4 align-middle';
                tdStatus.innerHTML = this.renderMotivoTabelaHtml(item);
            } else {
                tdStatus.className = 'py-3 px-5 whitespace-nowrap truncate align-middle';
                tdStatus.innerHTML = `
                    <span class="text-on-surface-variant/60 text-[11px] font-normal italic" style="font-size: 11px;">Sem motivo informado</span>
                `;
            }
        } else {
            let badgeClass = 'bg-error-container text-on-error-container'; // Aberto
            if (isBloqueada) badgeClass = 'bg-amber-100 text-amber-900 border border-amber-300 font-bold';
            if (isEmAndamento) badgeClass = 'bg-amber-100 text-amber-800 border border-amber-300';
            if (item.statusBadgeLabel === 'Iniciado') badgeClass = 'bg-secondary-fixed text-on-secondary-fixed-variant border border-secondary/40';
            if (isConcluida) badgeClass = 'bg-success-container text-on-success-container';
            if (isCancelada) badgeClass = 'bg-surface-container-high text-on-surface-variant';
            if (isRejeitada) badgeClass = 'bg-rose-100 text-rose-800 border border-rose-300';
            if (isPendente) badgeClass = 'bg-surface-container-high text-on-surface';
            const statusHighlightRing = (hlTerms.status && hlTerms.status.length > 0) ? 'ring-2 ring-emerald-400/80' : '';

            let prorrogBadgeHtml = '';
            if (isManutentorView) {
                const protKey = String(item.protocolo || '').trim().toUpperCase();
                const prInfo = window.prorrogacoesPorProtocolo ? window.prorrogacoesPorProtocolo[protKey] : null;
                if (prInfo && prInfo.status === 'pendente') {
                    prorrogBadgeHtml = `<div class="mt-1"><span class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200" title="Aguardando decisão do gestor">Prorrogação pendente</span></div>`;
                } else if (item.diasProrrogados > 0) {
                    prorrogBadgeHtml = `<div class="mt-1"><span class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200" title="Prazo estendido">+${item.diasProrrogados}d prorrogado</span></div>`;
                } else if (prInfo && prInfo.status === 'rejeitada') {
                    const obsTitle = prInfo.observacaoGestor ? `Motivo: ${String(prInfo.observacaoGestor).replace(/"/g, '&quot;')}` : 'Pedido rejeitado pelo gestor';
                    prorrogBadgeHtml = `<div class="mt-1"><span class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200" title="${obsTitle}">Prorrogação negada</span></div>`;
                }
            }

            tdStatus.innerHTML = `
                <span class="status-badge px-3 py-1.5 rounded-full text-label-sm font-label-sm font-semibold inline-flex items-center justify-center gap-1 text-center w-[150px] max-w-full truncate transition-colors ${badgeClass} ${statusHighlightRing}" data-status="${item.normalizedStatus}">
                    ${isBloqueada ? '<span class="material-symbols-outlined text-[14px]">lock</span>' : ''}
                    <span>${hl(item.statusBadgeLabel, 'status')}</span>
                </span>
                ${prorrogBadgeHtml}
            `;
        }

        // Actions Column
        const tdAcoes = document.createElement('td');
        tdAcoes.className = 'py-3 px-5 whitespace-nowrap truncate text-center align-middle';
        tdAcoes.setAttribute('onclick', 'event.stopPropagation()');

        const editButtonHtml = isManutentorView ? '' : `
            <button class="btn-edit text-on-surface-variant hover:text-secondary hover:bg-surface-container-high p-1 rounded transition-all duration-200 active:scale-90 ${isConcluida ? 'hidden' : ''}" onclick="window.osController.abrirEdicaoOS('${item.protocolo || item.id}', event)" title="Editar Ordem de Serviço">
                <span class="material-symbols-outlined text-[20px]">edit</span>
            </button>
        `;

        const rejectButtonHtml = isManutentorView ? `
            <button class="btn-reject text-error hover:bg-error-container p-1 rounded transition-all duration-200 active:scale-90 ${isAberto || isEmAndamento ? '' : 'hidden'}" onclick="window.osController.handleStatusAction('${item.protocolo || item.id}', 'rejeitada', event)" title="Rejeitar Ordem de Serviço (Rejeitada)">
                <span class="material-symbols-outlined text-[20px]">thumb_down</span>
            </button>
        ` : `
            <button class="btn-reject text-error hover:bg-error-container p-1 rounded transition-all duration-200 active:scale-90 ${isAberto || isEmAndamento || isPendente || isBloqueada ? '' : 'hidden'}" onclick="window.osController.handleStatusAction('${item.protocolo || item.id}', 'cancelada', event)" title="Cancelar (Cancelada)">
                <span class="material-symbols-outlined text-[20px]">close</span>
            </button>
        `;

        const approveButtonHtml = isManutentorView ? '' : `
            <button class="btn-approve text-success hover:bg-success-container p-1 rounded transition-all duration-200 active:scale-90 ${isPendente ? '' : 'hidden'}" onclick="window.osController.handleStatusAction('${item.protocolo || item.id}', 'aberto', event)" title="Aprovar (Em aberto)">
                <span class="material-symbols-outlined text-[20px]">check</span>
            </button>
        `;

        const blockButtonHtml = isManutentorView ? '' : `
            <button class="btn-block text-amber-700 hover:bg-amber-100 p-1 rounded transition-all duration-200 active:scale-90 ${isAberto ? '' : 'hidden'}" onclick="window.osController.handleStatusAction('${item.protocolo || item.id}', 'bloqueada', event)" title="Bloquear OS temporariamente">
                <span class="material-symbols-outlined text-[20px]">lock</span>
            </button>
        `;

        const unblockButtonHtml = isManutentorView ? '' : `
            <button class="btn-unblock text-success hover:bg-success-container p-1 rounded transition-all duration-200 active:scale-90 ${isBloqueada ? '' : 'hidden'}" onclick="window.osController.handleStatusAction('${item.protocolo || item.id}', 'aberto', event)" title="Liberar OS (Retornar para Em aberto)">
                <span class="material-symbols-outlined text-[20px]">lock_open</span>
            </button>
        `;

        const revertButtonHtml = isManutentorView ? '' : `
            <button class="btn-revert text-secondary hover:bg-secondary/10 p-1 rounded transition-all duration-200 active:scale-90 ${isConcluida || isCancelada || isRejeitada || isEmAndamento ? '' : 'hidden'}" onclick="window.osController.handleStatusAction('${item.protocolo || item.id}', 'aberto', event)" title="Reverter para Em aberto">
                <span class="material-symbols-outlined text-[20px]">undo</span>
            </button>
        `;

        const corrigirPlaquetaButtonHtml = (isConcluida && !item.travadaPagamento) ? `
            <button class="text-amber-600 hover:bg-amber-50 p-1 rounded transition-all duration-200 active:scale-90 cursor-pointer" onclick="window.osController.corrigirPlaquetaOS('${item.protocolo || item.id}', event)" title="Corrigir Plaqueta / Coordenada / Poste">
                <span class="material-symbols-outlined text-[20px]">edit_location_alt</span>
            </button>
        ` : '';

        const prorrogarButtonHtml = (isManutentorView && !isConcluida && !isCancelada && !isRejeitada && !item.travadaPagamento) ? `
            <button class="text-amber-600 hover:bg-amber-50 p-1 rounded transition-all duration-200 active:scale-90 cursor-pointer" onclick="event.stopPropagation(); window.prorrogacoesController?.abrirModalSolicitacaoIndividual('${item.protocolo || item.id}')" title="Solicitar Prorrogação / Justificativa">
                <span class="material-symbols-outlined text-[20px]">more_time</span>
            </button>
        ` : '';

        tdAcoes.innerHTML = `
            <div class="flex items-center justify-center gap-1 action-buttons">
                ${approveButtonHtml}
                ${unblockButtonHtml}
                ${blockButtonHtml}
                ${prorrogarButtonHtml}
                ${rejectButtonHtml}
                <button class="btn-complete text-success hover:bg-success-container p-1 rounded transition-all duration-200 active:scale-90 ${isAberto || isEmAndamento ? '' : 'hidden'}" onclick="window.osController.handleStatusAction('${item.protocolo || item.id}', 'concluida', event)" title="Concluir / Finalizar OS">
                    <span class="material-symbols-outlined text-[20px]">task_alt</span>
                </button>
                ${corrigirPlaquetaButtonHtml}
                ${revertButtonHtml}
                ${editButtonHtml}
            </div>
        `;

        tr.appendChild(tdCheckbox);
        tr.appendChild(tdProtocolo);
        tr.appendChild(tdData);
        tr.appendChild(tdEndereco);
        tr.appendChild(tdProblema);
        tr.appendChild(tdStatus);
        tr.appendChild(tdAcoes);

        return tr;
    }

    /**
     * Formata o motivo de pendência/aprovação com links interativos para abrir OSs duplicadas
     * @param {string} motivo Texto do motivo
     * @param {object} options { isTable: boolean, stopPropagation: boolean }
     * @returns {string} HTML com botões interativos
     */
    /**
     * Formata o motivo de pendência/aprovação com links interativos para abrir OSs duplicadas
     * e opção para comparar diretamente no mapa de Reparo Recente.
     * @param {string} motivo Texto do motivo
     * @param {object} options { isTable: boolean, stopPropagation: boolean, currentProtocolo: string, item: object, omitButton: boolean }
     * @returns {string} HTML com botões interativos
     */
    formatarMotivoComLinks(motivo, options = {}) {
        if (!motivo) return '';
        if (options.isTable && !options.omitButton) {
            const itemObj = options.item || { motivoAprovacao: motivo, protocolo: options.currentProtocolo || options.protocolo };
            return this.renderMotivoTabelaHtml(itemObj);
        }
        let baseHtml = '';
        if (window.ChamadoModel && typeof window.ChamadoModel.formatarMotivoHtml === 'function') {
            baseHtml = window.ChamadoModel.formatarMotivoHtml(motivo, { ...options, omitButton: true });
        } else {
            baseHtml = this._fallbackFormatarMotivo(motivo, options);
        }

        // Se options.omitButton estiver ativo, retorna apenas o texto com links
        if (options.omitButton) {
            return baseHtml;
        }

        const currentProt = options.currentProtocolo || options.protocolo || (options.item && (options.item.protocolo || options.item.id));
        const protMotivo = this.extrairProtocoloMotivo(motivo);
        const isReparo = this.isReparoRecenteMotivo(motivo);

        // Se identificamos o protocolo do motivo e a OS atual, e se trata de reparo recente (ou solicitado explicitamente):
        if (protMotivo && currentProt && (isReparo || options.incluirBotaoComparar)) {
            const stopProp = options.stopPropagation ? 'event.stopPropagation(); ' : '';
            const isTable = Boolean(options.isTable);
            const btnClass = isTable
                ? 'inline-flex items-center gap-1 font-sans font-bold text-[10.5px] bg-amber-600 hover:bg-amber-700 text-white px-1.5 py-0.5 rounded shadow-2xs transition-all cursor-pointer select-none active:scale-95 ml-1'
                : 'inline-flex items-center gap-1.5 font-sans font-bold text-xs bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 rounded-lg shadow-2xs transition-all cursor-pointer select-none active:scale-95 ml-1.5';
            const iconSize = isTable ? '12px' : '14px';
            const btnLabel = 'Comparar';

            const btnComparar = `<button type="button" onclick="${stopProp}window.osController ? window.osController.compararReparoRecenteNoMapa('${currentProt}', '${protMotivo}', event) : (window.compararReparoRecenteNoMapa && window.compararReparoRecenteNoMapa('${currentProt}', '${protMotivo}', event))" class="${btnClass}" title="Comparar a OS #${currentProt} com o Reparo Recente #${protMotivo} no mapa Mapbox"><span class="material-symbols-outlined text-[${iconSize}] pointer-events-none">map</span><span>${btnLabel}</span></button>`;

            return `<span class="inline-flex items-center flex-wrap gap-1">${baseHtml}${btnComparar}</span>`;
        }

        return baseHtml;
    }

    /**
     * Fallback para formatação do motivo caso ChamadoModel.formatarMotivoHtml não esteja disponível
     */
    _fallbackFormatarMotivo(motivo, options = {}) {
        if (!motivo) return '';
        const stopProp = options.stopPropagation ? 'event.stopPropagation(); ' : '';
        const isTable = Boolean(options.isTable);
        const btnClass = isTable
            ? 'inline-flex items-center gap-1 font-mono font-bold text-[11px] text-secondary hover:text-on-secondary-fixed bg-surface-container-lowest hover:bg-secondary-fixed/60 border border-secondary/40 hover:border-secondary/60 px-1.5 py-0.5 rounded shadow-2xs transition-all cursor-pointer select-none mx-0.5 active:scale-95'
            : 'inline-flex items-center gap-1 font-mono font-bold text-xs text-secondary hover:text-on-secondary-fixed bg-surface-container-lowest hover:bg-secondary-fixed/60 border border-secondary/40 hover:border-secondary/60 px-2 py-0.5 rounded shadow-2xs transition-all cursor-pointer align-middle select-none mx-0.5 active:scale-95';

        const escapeHtml = (str) => String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        let safeText = escapeHtml(motivo);
        safeText = safeText.replace(/\(há\s+(\d+)d\s+a\s+(\d+)m\)/gi, (m, d, dist) => {
            const dTxt = d === '1' ? '1 dia' : `${d} dias`;
            const mTxt = dist === '1' ? '1 metro' : `${dist} metros`;
            return `(há ${dTxt}, a ${mTxt})`;
        }).replace(/\((hoje|ontem)\s+a\s+(\d+)m\)/gi, (m, quando, dist) => {
            const mTxt = dist === '1' ? '1 metro' : `${dist} metros`;
            return `(${quando}, a ${mTxt})`;
        });
        const regex = /(?:#([A-Za-z0-9_-]+)|\b(IP[0-9A-Za-z]{6,14}|PC[0-9A-Za-z]{6,14})\b)/g;

        return safeText.replace(regex, (match, p1, p2) => {
            const rawProt = p1 || p2;
            const cleanProt = String(rawProt).replace(/^#/, '').trim();
            const displayProt = '#' + cleanProt;
            const iconSize = isTable ? '12px' : '13px';
            return `<button type="button" onclick="${stopProp}window.abrirDetalhesOSModal('${cleanProt}')" class="${btnClass}" title="Abrir Ordem de Serviço ${displayProt}"><span class="material-symbols-outlined text-[${iconSize}] text-secondary pointer-events-none">open_in_new</span><span>${displayProt}</span></button>`;
        });
    }

    /**
     * Extrai o protocolo da OS motivo citada no texto (ex: "Reparo recente #IP12RY3100926" -> "IP12RY3100926")
     */

    _escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    /**
     * Extrai informações estruturadas do motivo da pendência
     */
    extrairInfoMotivo(motivoTexto) {
        if (window.ChamadoModel && typeof window.ChamadoModel.extrairInfoMotivo === 'function') {
            return window.ChamadoModel.extrairInfoMotivo(motivoTexto);
        }
        if (!motivoTexto || typeof motivoTexto !== 'string') {
            return { textoLimpo: '', protocolos: [], protocolo: '', isReparo: false };
        }
        const lower = motivoTexto.toLowerCase();
        const isReparo = lower.includes('reparo recente') || lower.includes('reincid') || lower.includes('reincidencia') || /\(h[aá]\s+\d+d?\s+a\s+\d+m?\)/i.test(motivoTexto);
        const regexProtAll = /(?:#([A-Za-z0-9_-]+)|\b(IP[0-9A-Za-z]{6,14}|PC[0-9A-Za-z]{6,14})\b)/gi;
        const protocolos = [];
        let match;
        while ((match = regexProtAll.exec(motivoTexto)) !== null) {
            const raw = (match[1] || match[2] || '').trim().replace(/^#/, '');
            if (raw && !protocolos.includes(raw)) {
                protocolos.push(raw);
            }
        }
        let textoLimpo = motivoTexto;
        for (const prot of protocolos) {
            const escProt = prot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            textoLimpo = textoLimpo.replace(new RegExp(`(?:#\\s*${escProt}\\b|\\b${escProt}\\b)`, 'gi'), '');
        }
        textoLimpo = textoLimpo.replace(/\s{2,}/g, ' ').trim();
        return { textoLimpo, protocolos, protocolo: protocolos[0] || '', isReparo };
    }

    /**
     * Renderiza o bloco de Motivo de Pendência/Aprovação formatado para o modal de detalhes da OS.
     * Quando for Reparo Recente (ou tiver protocolo associado), exibe em 2 linhas limpas:
     * - Linha 1: Texto descritivo limpo (ex: "Reparo recente (há 12 dias, a 42 metros)")
     * - Linha 2: Os dois botões com mesma estrutura física: Protocolo e Comparar no Mapa
     */

    /**
     * Renderiza o badge de Motivo para a tabela do Painel
     */
    renderMotivoTabelaHtml(item) {
        if (window.ChamadoModel && typeof window.ChamadoModel.renderMotivoTabelaHtml === 'function') {
            return window.ChamadoModel.renderMotivoTabelaHtml(item);
        }
        if (!item || !item.motivoAprovacao) return '';
        const motivo = String(item.motivoAprovacao).trim();
        const currentProt = String(item.protocolo || item.id || '').replace(/^#/, '').trim();
        const info = this.extrairInfoMotivo(motivo);
        if (info.protocolos && info.protocolos.length > 0) {
            const btnBaseClass = 'inline-flex items-center justify-center gap-1 px-2 h-[22px] box-border rounded text-[10.5px] font-semibold leading-none shadow-2xs transition-all cursor-pointer select-none active:scale-95';
            const btnProtClass = `${btnBaseClass} bg-surface-container-lowest hover:bg-secondary-fixed/60 text-secondary hover:text-on-secondary-fixed-variant border border-secondary/40 hover:border-secondary/60`;
            const btnCompClass = `${btnBaseClass} bg-surface-container-lowest hover:bg-amber-100/80 text-amber-900 hover:text-amber-950 border border-amber-300 hover:border-amber-400`;

            const btns = info.protocolos.map(cleanProt => `
                <button type="button" onclick="event.stopPropagation(); window.abrirDetalhesOSModal('${cleanProt}')" class="${btnProtClass}" title="Abrir Ordem de Serviço #${cleanProt}">
                    <span class="material-symbols-outlined text-[12px] leading-none text-secondary pointer-events-none">open_in_new</span>
                    <span class="leading-none">#${cleanProt}</span>
                </button>
            `.trim()).join('');

            // Reparo Recente: 2 linhas
            if (info.isReparo) {
                let btnComp = '';
                if (currentProt && info.protocolo) {
                    btnComp = `
                        <button type="button" onclick="event.stopPropagation(); window.osController ? window.osController.compararReparoRecenteNoMapa('${currentProt}', '${info.protocolo}', event) : (window.compararReparoRecenteNoMapa && window.compararReparoRecenteNoMapa('${currentProt}', '${info.protocolo}', event))" class="${btnCompClass}" title="Comparar a OS #${currentProt} com o Reparo Recente #${info.protocolo} no mapa Mapbox">
                            <span class="material-symbols-outlined text-[12px] leading-none text-amber-700 pointer-events-none">map</span>
                            <span class="leading-none">Comparar</span>
                        </button>
                    `.trim();
                }

                return `
                    <div class="inline-flex flex-col gap-1 p-1.5 rounded-lg bg-amber-50/80 text-amber-950 border border-amber-200/90 shadow-2xs max-w-full text-left" title="${this._escapeHtml(motivo)}">
                        <div class="flex items-center gap-1.5 text-[11px] font-semibold leading-tight truncate">
                            <span class="material-symbols-outlined text-[13px] text-amber-700 shrink-0">history</span>
                            <span class="truncate">${this._escapeHtml(info.textoLimpo || motivo)}</span>
                        </div>
                        <div class="flex items-center gap-1.5 pt-0.5 whitespace-nowrap">
                            ${btns}
                            ${btnComp}
                        </div>
                    </div>
                `.trim();
            }

            // Duplicata / outros motivos curtos com protocolo: na mesma linha
            const labelDuplicata = info.textoLimpo || 'Duplicata';
            return `
                <div class="inline-flex items-center gap-1.5 p-1 px-2 rounded-lg bg-amber-50/80 text-amber-950 border border-amber-200/90 shadow-2xs max-w-full text-left" title="${this._escapeHtml(motivo)}">
                    <span class="material-symbols-outlined text-[13px] text-amber-700 shrink-0">content_copy</span>
                    <span class="text-[11px] font-semibold leading-none truncate">${this._escapeHtml(labelDuplicata)}</span>
                    <div class="inline-flex items-center gap-1 shrink-0">
                        ${btns}
                    </div>
                </div>
            `.trim();
        }

        return `
            <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] leading-tight font-semibold bg-amber-50 text-amber-900 border border-amber-200/80 max-w-full shadow-2xs truncate text-left" title="${this._escapeHtml(motivo)}">
                <span class="truncate">${this._escapeHtml(motivo)}</span>
            </div>
        `.trim();
    }

    renderMotivoAprovacaoDetalhesHtml(item) {
        if (window.ChamadoModel && typeof window.ChamadoModel.renderMotivoDetalhesHtml === 'function') {
            return window.ChamadoModel.renderMotivoDetalhesHtml(item);
        }
        if (!item || !item.motivoAprovacao) return '';
        const motivo = String(item.motivoAprovacao).trim();
        const currentProt = String(item.protocolo || item.id || '').replace(/^#/, '').trim();
        const info = this.extrairInfoMotivo(motivo);
        if (info.protocolos && info.protocolos.length > 0) {
            const btnBaseClass = 'inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] sm:min-h-0 sm:h-[30px] box-border rounded-lg text-xs font-semibold leading-none shadow-2xs transition-all cursor-pointer select-none active:scale-95';
            const btnProtClass = `${btnBaseClass} bg-surface-container-lowest hover:bg-secondary-fixed/60 text-secondary hover:text-on-secondary-fixed-variant border border-secondary/40 hover:border-secondary/60`;
            const btnCompClass = `${btnBaseClass} bg-surface-container-lowest hover:bg-amber-100/80 text-amber-900 hover:text-amber-950 border border-amber-300 hover:border-amber-400`;

            const btns = info.protocolos.map(cleanProt => `
                <button type="button" onclick="event.stopPropagation(); window.abrirDetalhesOSModal('${cleanProt}')" class="${btnProtClass}" title="Abrir Ordem de Serviço #${cleanProt}">
                    <span class="material-symbols-outlined text-[15px] leading-none text-secondary pointer-events-none">open_in_new</span>
                    <span class="leading-none">#${cleanProt}</span>
                </button>
            `.trim()).join('');

            // Se for Reparo Recente: 2 linhas
            if (info.isReparo) {
                let btnComp = '';
                if (currentProt && info.protocolo) {
                    btnComp = `
                        <button type="button" onclick="event.stopPropagation(); window.osController ? window.osController.compararReparoRecenteNoMapa('${currentProt}', '${info.protocolo}', event) : (window.compararReparoRecenteNoMapa && window.compararReparoRecenteNoMapa('${currentProt}', '${info.protocolo}', event))" class="${btnCompClass}" title="Comparar a OS #${currentProt} com o Reparo Recente #${info.protocolo} no mapa Mapbox">
                            <span class="material-symbols-outlined text-[15px] leading-none text-amber-700 pointer-events-none">map</span>
                            <span class="leading-none">Comparar</span>
                        </button>
                    `.trim();
                }

                return `
                    <div class="bg-amber-50/80 border border-amber-200/90 rounded-xl p-2.5 space-y-2 shadow-2xs mt-1 min-w-0">
                        <div class="font-semibold text-amber-950 text-xs leading-snug flex items-center gap-1.5 min-w-0">
                            <span class="material-symbols-outlined text-[16px] text-amber-700 shrink-0">history</span>
                            <span class="min-w-0 break-words">${this._escapeHtml(info.textoLimpo || motivo)}</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 pt-0.5">
                            ${btns}
                            ${btnComp}
                        </div>
                    </div>
                `.trim();
            }

            // Se for Duplicata: na mesma linha
            const labelDuplicata = info.textoLimpo || 'Duplicata';
            return `
                <div class="bg-amber-50/80 border border-amber-200/90 rounded-xl p-2.5 sm:p-2 sm:px-3 shadow-2xs mt-1 min-w-0">
                    <div class="flex items-center flex-wrap gap-2">
                        <span class="material-symbols-outlined text-[16px] text-amber-700 shrink-0">content_copy</span>
                        <span class="font-semibold text-amber-950 text-xs leading-snug sm:leading-none min-w-0 break-words">${this._escapeHtml(labelDuplicata)}</span>
                        <div class="inline-flex flex-wrap items-center gap-2">
                            ${btns}
                        </div>
                    </div>
                </div>
            `.trim();
        }

        return `
            <div class="bg-amber-50/80 border border-amber-200/90 rounded-xl px-3 py-2 text-xs font-semibold text-amber-950 shadow-2xs mt-1 leading-relaxed min-w-0 break-words">
                ${this._escapeHtml(motivo)}
            </div>
        `.trim();
    }

    extrairProtocoloMotivo(motivoTexto) {
        if (!motivoTexto || typeof motivoTexto !== 'string') return '';
        const regex = /(?:#([A-Za-z0-9_-]+)|\b(IP[0-9A-Za-z]{6,14}|PC[0-9A-Za-z]{6,14})\b)/i;
        const match = regex.exec(motivoTexto);
        if (match) {
            const raw = (match[1] || match[2] || '').trim();
            return raw.replace(/^#/, '');
        }
        return '';
    }

    /**
     * Verifica se o motivo da pendência refere-se a um Reparo Recente ou Reincidência
     */
    isReparoRecenteMotivo(motivoTexto) {
        if (!motivoTexto || typeof motivoTexto !== 'string') return false;
        const lower = motivoTexto.toLowerCase();
        return lower.includes('reparo recente') || lower.includes('reincid') || lower.includes('reincidencia') || /\(h[aá]\s+\d+d\s+a\s+\d+m\)/i.test(motivoTexto);
    }

    /**
     * Renderiza o botão destacado "Comparar no Mapa" para exibição no modal de detalhes ou na tabela
     */
    renderBotaoCompararReparoRecente(item, options = {}) {
        if (!item || !item.motivoAprovacao) return '';
        const motivo = item.motivoAprovacao;
        const protMotivo = this.extrairProtocoloMotivo(motivo);
        if (!protMotivo) return '';

        const isReparo = this.isReparoRecenteMotivo(motivo);
        const currentProt = item.protocolo || item.id || '';
        const isTable = Boolean(options.isTable);
        const stopProp = options.stopPropagation ? 'event.stopPropagation(); ' : '';

        const btnClass = isTable
            ? 'inline-flex items-center gap-1 font-sans font-bold text-[10.5px] bg-amber-600 hover:bg-amber-700 text-white px-2 py-0.5 rounded shadow-2xs transition-all cursor-pointer select-none active:scale-95'
            : 'inline-flex items-center gap-1.5 font-sans font-bold text-xs bg-amber-600 hover:bg-amber-700 text-white px-3 py-1 rounded-lg shadow-xs transition-all cursor-pointer select-none active:scale-95';
        const iconSize = isTable ? '12px' : '15px';
        const label = 'Comparar';

        return `<button type="button" onclick="${stopProp}window.osController ? window.osController.compararReparoRecenteNoMapa('${currentProt}', '${protMotivo}', event) : (window.compararReparoRecenteNoMapa && window.compararReparoRecenteNoMapa('${currentProt}', '${protMotivo}', event))" class="${btnClass}" title="Comparar localização da OS #${currentProt} com o ${isReparo ? 'Reparo Recente' : 'OS Motivo'} #${protMotivo} no mapa Mapbox">
            <span class="material-symbols-outlined text-[${iconSize}] pointer-events-none">map</span>
            <span>${label}</span>
        </button>`;
    }

    /**
     * Abre a comparação direta da OS pendente e da OS do reparo recente no modal do mapa
     */
    async compararReparoRecenteNoMapa(protocoloPendente, protocoloMotivo, event) {
        if (event && typeof event.stopPropagation === 'function') {
            event.stopPropagation();
        }

        const cleanPendente = String(protocoloPendente || '').replace(/^#/, '').trim();
        let cleanMotivo = String(protocoloMotivo || '').replace(/^#/, '').trim();

        console.log(`🗺️ [OSController] Comparando no mapa: Pendente #${cleanPendente} vs Reparo Recente #${cleanMotivo}`);

        // 1. Localizar item pendente na memória ou banco
        let itemPendente = (this.chamadosList || []).find(c => {
            const p = String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === cleanPendente.toUpperCase();
        }) || (this.pendentesList || []).find(c => {
            const p = String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === cleanPendente.toUpperCase();
        });

        if (!itemPendente && window.ChamadosRepository) {
            try {
                const repo = new window.ChamadosRepository();
                itemPendente = await repo.fetchById(cleanPendente);
            } catch(e) {
                console.warn('⚠️ [OSController] Falha ao buscar OS pendente:', e);
            }
        }

        // Se cleanMotivo não foi fornecido, extrai do motivoAprovacao
        if (!cleanMotivo && itemPendente && itemPendente.motivoAprovacao) {
            cleanMotivo = this.extrairProtocoloMotivo(itemPendente.motivoAprovacao);
        }

        if (!cleanMotivo) {
            const msg = 'Nenhum protocolo de reparo recente identificado no motivo.';
            if (window.Toast) window.Toast.show(msg, 'warning');
            else window.showAlertModal(msg);
            return;
        }

        // 2. Localizar item motivo na memória ou banco
        let itemMotivo = (this.chamadosList || []).find(c => {
            const p = String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === cleanMotivo.toUpperCase();
        });

        if (!itemMotivo || !itemMotivo._isEnriched) {
            if (window.ChamadosRepository) {
                try {
                    const repo = new window.ChamadosRepository();
                    const fetchedMotivo = await repo.fetchById(cleanMotivo);
                    if (fetchedMotivo) {
                        const ModelClass = window.ChamadoModel;
                        itemMotivo = (fetchedMotivo instanceof ModelClass) ? fetchedMotivo : (ModelClass && typeof ModelClass.fromRow === 'function' ? ModelClass.fromRow(fetchedMotivo) : (ModelClass ? new ModelClass(fetchedMotivo) : fetchedMotivo));
                        itemMotivo._isEnriched = true;
                        if (Array.isArray(this.chamadosList)) {
                            const exIdx = this.chamadosList.findIndex(c => String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase() === cleanMotivo.toUpperCase());
                            if (exIdx >= 0) this.chamadosList[exIdx] = itemMotivo;
                            else this.chamadosList.push(itemMotivo);
                        }
                    }
                } catch(e) {
                    console.warn('⚠️ [OSController] Falha ao buscar OS motivo sob demanda:', e);
                }
            }
        }

        // 3. Abrir o Modal do Mapa
        if (typeof window.abrirMapaPendentesAprovacaoModal === 'function') {
            await window.abrirMapaPendentesAprovacaoModal(cleanPendente, cleanMotivo);
        } else if (typeof window.abrirMapaPonto === 'function') {
            // Fallback caso o modal de pendentes não esteja disponível
            window.abrirMapaPonto(itemPendente || cleanPendente, 0, event);
        } else {
            console.error('❌ [OSController] Nenhum modal de mapa disponível no DOM.');
        }
    }

    /**
     * Binds search inputs, filter triggers, and modal actions
     */
    setupPainelEventListeners() {
        // Intercepta fechamento do modal para limpar histórico de navegação entre OSs
        const origFechar = window.fecharDetalhesOSModal;
        window.fecharDetalhesOSModal = () => {
            this.modalHistory = [];
            this.currentModalProtocolo = null;
            if (typeof origFechar === 'function') origFechar();
        };
        window.voltarModalOS = () => this.voltarModalOS();
        window.compararReparoRecenteNoMapa = (pPendente, pMotivo, ev) => this.compararReparoRecenteNoMapa(pPendente, pMotivo, ev);
        window.abrirEdicaoOS = (id, ev) => this.abrirEdicaoOS(id, ev);

        // Main search bar input (delegated to SmartSearchBar when active)
        if (window.smartSearchBar && typeof window.smartSearchBar.getState === 'function') {
            this.activeFilters.smartSearch = window.smartSearchBar.getState();
            this.activeFilters.search = this.activeFilters.smartSearch.liveText || '';
        } else {
            const searchInput = document.getElementById('search-input');
            if (searchInput) {
                if (searchInput.value) {
                    this.activeFilters.search = searchInput.value;
                }
                searchInput.addEventListener('input', (e) => {
                    this.activeFilters.search = e.target.value;
                    this.renderTable();
                    if (typeof window.applyCombinedFilters === 'function') {
                        window.applyCombinedFilters();
                    }
                });
            }
        }

        // Protocol column search input
        const protocolInput = document.getElementById('protocol-search-input');
        if (protocolInput) {
            let debounceProtocol;
            protocolInput.addEventListener('input', (e) => {
                clearTimeout(debounceProtocol);
                debounceProtocol = setTimeout(() => {
                    this.activeFilters.protocol = e.target.value;
                    const indicator = document.getElementById('protocol-filter-indicator');
                    if (indicator) {
                        if (e.target.value.trim() || this.activeFilters.protocolPrefix) indicator.classList.remove('hidden');
                        else indicator.classList.add('hidden');
                    }
                    this.renderTable();
                }, 200);
            });
        }

        // Checkbox problem filters
        const problemFilterAll = document.getElementById('problem-filter-all');
        const problemCheckboxes = document.querySelectorAll('input[name="problem-filter"].problem-checkbox');
        const problemIndicator = document.getElementById('problem-filter-indicator');

        const updateProblemFilterState = () => {
            const checkedBoxes = document.querySelectorAll('input[name="problem-filter"].problem-checkbox:checked');
            const checkedValues = Array.from(checkedBoxes).map(cb => cb.value);
            const totalCheckboxes = problemCheckboxes.length;

            if (problemFilterAll) {
                problemFilterAll.checked = (checkedValues.length === totalCheckboxes && totalCheckboxes > 0);
            }

            if (checkedValues.length === totalCheckboxes || (checkedValues.length === 0 && problemFilterAll && problemFilterAll.checked)) {
                this.activeFilters.problem = ['all'];
                if (problemIndicator) problemIndicator.classList.add('hidden');
            } else {
                this.activeFilters.problem = checkedValues;
                if (problemIndicator) {
                    problemIndicator.classList.remove('hidden');
                }
            }
            this.renderTable();
        };

        if (problemFilterAll) {
            problemFilterAll.addEventListener('change', (e) => {
                const isChecked = e.target.checked;
                problemCheckboxes.forEach(cb => cb.checked = isChecked);
                updateProblemFilterState();
            });
        }

        problemCheckboxes.forEach(cb => {
            cb.addEventListener('change', () => {
                updateProblemFilterState();
            });
        });

        // Checkbox status filters
        const statusFilterAll = document.getElementById('status-filter-all');
        const statusCheckboxes = document.querySelectorAll('input[name="status-filter"].status-checkbox');
        const statusIndicator = document.getElementById('status-filter-indicator');

        const updateStatusFilterState = () => {
            const checkedBoxes = document.querySelectorAll('input[name="status-filter"].status-checkbox:checked');
            const checkedValues = Array.from(checkedBoxes).map(cb => cb.value);
            const totalCheckboxes = statusCheckboxes.length;

            if (statusFilterAll) {
                statusFilterAll.checked = (checkedValues.length === totalCheckboxes && totalCheckboxes > 0);
            }

            if (checkedValues.length === totalCheckboxes || (checkedValues.length === 0 && statusFilterAll && statusFilterAll.checked)) {
                this.activeFilters.status = ['all'];
                if (statusIndicator) statusIndicator.classList.add('hidden');
            } else {
                this.activeFilters.status = checkedValues;
                if (statusIndicator) {
                    statusIndicator.classList.remove('hidden');
                }
            }
            this.renderTable();
        };

        if (statusFilterAll) {
            statusFilterAll.addEventListener('change', (e) => {
                const isChecked = e.target.checked;
                statusCheckboxes.forEach(cb => cb.checked = isChecked);
                updateStatusFilterState();
            });
        }

        statusCheckboxes.forEach(cb => {
            cb.addEventListener('change', () => {
                updateStatusFilterState();
            });
        });

        // Initialize status filter state based on DOM checkbox state
        updateStatusFilterState();
    }

    /**
     * Handles status change modal confirmation and triggers service update
     */
    handleStatusAction(id, targetUIStatus, event) {
        if (event) event.stopPropagation();
        const item = this.chamadosList.find(c => String(c.protocolo || "").toUpperCase() === String(id || "").toUpperCase() || String(c.id || "") === String(id));
        const protocol = item ? item.protocolo : id;

        if (targetUIStatus === 'concluida') {
            if (typeof window.abrirModalFinalizarOS === 'function') {
                window.abrirModalFinalizarOS(item || { id: id, protocolo: protocol });
            }
            return;
        }

        const isPendente = item && (item.normalizedStatus === 'pendente' || (item.status || '').toLowerCase().trim() === 'pendente');
        const isBloqueada = item && (item.normalizedStatus === 'bloqueada' || (item.status || '').toLowerCase().trim() === 'bloqueada');

        let title = 'Alterar Status';
        let message = `Deseja prosseguir com a alteração?`;
        let icon = 'check';
        let iconBgClass = 'bg-secondary-fixed text-secondary';
        let confirmBtnClass = 'bg-secondary text-white';
        let confirmText = 'Confirmar';

        if (targetUIStatus === 'aberto') {
            if (isPendente) {
                title = 'Aprovar OS';
                message = `Deseja aprovar o protocolo <strong class="text-on-surface font-semibold">${protocol}</strong>?<br>Seu status mudará para <strong class="text-error font-semibold">Em aberto</strong>.`;
                icon = 'check';
                iconBgClass = 'bg-emerald-100 text-emerald-700';
                confirmBtnClass = 'bg-emerald-600 hover:bg-emerald-700 text-white';
                confirmText = 'Aprovar';
            } else if (isBloqueada) {
                title = 'Liberar Ordem de Serviço';
                message = `Deseja liberar a ordem de serviço <strong class="text-on-surface font-semibold">${protocol}</strong> para a empresa manutentora?<br>Seu status mudará para <strong class="text-emerald-700 font-semibold">Em aberto</strong> e a data de liberação será atualizada.`;
                icon = 'lock_open';
                iconBgClass = 'bg-emerald-100 text-emerald-700';
                confirmBtnClass = 'bg-emerald-600 hover:bg-emerald-700 text-white';
                confirmText = 'Liberar OS';
            } else {
                title = 'Reverter OS';
                message = `Deseja reverter a ordem de serviço <strong class="text-on-surface font-semibold">${protocol}</strong>?<br>Seu status voltará para <strong class="text-error font-semibold">Em aberto</strong>.`;
                icon = 'undo';
                iconBgClass = 'bg-secondary-fixed text-secondary';
                confirmBtnClass = 'bg-secondary hover:bg-secondary-container text-on-secondary';
                confirmText = 'Reverter';
            }
        } else if (targetUIStatus === 'bloqueada') {
            title = 'Bloquear Ordem de Serviço';
            message = `Deseja temporariamente bloquear o protocolo <strong class="text-on-surface font-semibold">${protocol}</strong>?<br>A OS ficará oculta para o manutentor até ser liberada.`;
            icon = 'lock';
            iconBgClass = 'bg-amber-100 text-amber-800';
            confirmBtnClass = 'bg-amber-600 hover:bg-amber-700 text-white';
            confirmText = 'Bloquear OS';
        } else if (targetUIStatus === 'cancelada') {
            title = 'Cancelar Ordem de Serviço';
            message = `Deseja cancelar a Ordem de Serviço do protocolo <strong class="text-on-surface font-semibold">${protocol}</strong>?`;
            icon = 'close';
            iconBgClass = 'bg-rose-100 text-rose-700';
            confirmBtnClass = 'bg-rose-600 hover:bg-rose-700 text-white';
            confirmText = 'Cancelar OS';
        } else if (targetUIStatus === 'rejeitada') {
            title = 'Rejeitar Ordem de Serviço';
            message = `Deseja realmente rejeitar a Ordem de Serviço do protocolo <strong class="text-on-surface font-semibold">${protocol}</strong>?<br>Esta ação alterará o status da OS para <strong class="text-rose-700 font-semibold">Rejeitada</strong>.`;
            icon = 'thumb_down';
            iconBgClass = 'bg-rose-100 text-rose-700';
            confirmBtnClass = 'bg-rose-600 hover:bg-rose-700 text-white';
            confirmText = 'Rejeitar OS';
        }

        window.showConfirmModal({
            title: title,
            message: message,
            icon: icon,
            iconBgClass: iconBgClass,
            confirmBtnClass: confirmBtnClass,
            confirmText: confirmText,
            showJustification: true,
            requireJustification: (targetUIStatus === 'rejeitada' || targetUIStatus === 'cancelada' || (targetUIStatus === 'aberto' && !isPendente && !isBloqueada)),
            onConfirm: async (justification) => {
                try {
                    const targetId = (item && item.protocolo) ? item.protocolo : id;
                    
                    const _motivoPendenciaAnterior = (item && (item.motivoAprovacao || item.rawRow?.motivo_aprovacao)) ? String(item.motivoAprovacao || item.rawRow?.motivo_aprovacao).trim() : '';
                    // Atualização otimista imediata no objeto para feedback em tempo real
                    if (item) {
                        const newDbStatus = (targetUIStatus === 'aberto' ? 'Aberta' : (targetUIStatus === 'bloqueada' ? 'Bloqueada' : (targetUIStatus === 'cancelada' ? 'Cancelada' : (targetUIStatus === 'rejeitada' ? 'Rejeitada' : (targetUIStatus === 'concluida' ? 'Concluída' : 'Aberta')))));
                        item.rawStatus = newDbStatus;
                        item.status = newDbStatus;
                        if (item.rawRow) item.rawRow.status = newDbStatus;
                        if (targetUIStatus === 'aberto') {
                            const nowDate = new Date();
                            item.motivoAprovacao = '';
                            if (item.rawRow) item.rawRow.motivo_aprovacao = '';
                            item.dataLiberacao = nowDate;
                            if (item.rawRow) item.rawRow.data_liberacao = nowDate.toISOString();
                        }
                    }
                    this.renderTable();
                    if (typeof window.applyCombinedFilters === 'function') {
                        window.applyCombinedFilters();
                    }

                    let finalJustification = justification || '';
                    if (targetUIStatus === 'aberto' && (isPendente || isBloqueada) && _motivoPendenciaAnterior) {
                        const prefixoMotivo = `Motivo anterior da pendência/bloqueio: "${_motivoPendenciaAnterior}"`;
                        finalJustification = finalJustification ? `${prefixoMotivo} | Justificativa: ${finalJustification}` : prefixoMotivo;
                    }
                    await this.service.changeChamadoStatus(targetId, targetUIStatus, finalJustification);
                    await this.loadData(true);
                    if (typeof window.applyCombinedFilters === 'function') {
                        window.applyCombinedFilters();
                    }
                } catch (err) {
                    window.showAlertModal('Erro ao atualizar status no Supabase: ' + err.message);
                    await this.loadData(true);
                }
            }
        });
    }

    /**
     * Handles problem select change
     */
    async handleProblemChange(id, selectElement) {
        const newProblem = selectElement.options[selectElement.selectedIndex].text;
        const item = this.chamadosList.find(c => c.id === id);
        
        try {
            await this.service.repository.updateProblem(id, newProblem);
            if (item) item.problemaInicial = newProblem;
            
            // Update select color style
            const val = selectElement.value;
            selectElement.className = selectElement.className.replace(/bg-\[\#[a-f0-9]+\]|text-\[\#[a-f0-9]+\]|\bbg-(?:warning-container|secondary-fixed|surface-container-high|orange-100)\b|\btext-(?:on-warning-container|on-secondary-fixed-variant|on-surface-variant|orange-800)\b/g, '');
            if (val === 'lampada-queimada') selectElement.classList.add('bg-warning-container', 'text-on-warning-container');
            else if (val === 'acesa-dia') selectElement.classList.add('bg-secondary-fixed', 'text-on-secondary-fixed-variant');
            else if (val === 'lampada-quebrada') selectElement.classList.add('bg-orange-100', 'text-orange-800');
            else selectElement.classList.add('bg-surface-container-high', 'text-on-surface-variant');

        } catch (err) {
            console.error('Falha ao atualizar problema:', err);
        }
    }

    /**
     * Abre a Ordem de Serviço selecionada no modal para edição
     */

    // =========================================================================
    // MÓDULO AUDITORIA
    // =========================================================================

    isSmartSearchActive() {
        if (!window.SmartSearchEngine) return false;
        const st = this.smartSearchState || {};
        return Boolean((st.chips && st.chips.length > 0) || (st.liveText && st.liveText.trim().length > 0));
    }

    rebuildItemsIndex() {
        const map = new Map();
        const addList = (arr) => {
            if (!Array.isArray(arr)) return;
            arr.forEach(item => {
                if (!item) return;
                const p = String(item.protocolo || '').trim().toUpperCase();
                const id = String(item.id || '').trim().toUpperCase();
                if (p && !map.has(p)) map.set(p, item);
                if (id && !map.has(id)) map.set(id, item);
            });
        };
        addList(this.completedPagination && this.completedPagination.items);
        addList(this.auditDivergentList);
        addList(this.pracaServicesList);
        addList(this.emergenciaServicesList);
        addList(this.concludedList);
        addList(this.chamadosList);
        this._itemsByIdMap = map;
    }

    setSmartSearchStateAuditoria(smartState) {
        this.smartSearchState = smartState || {
            activeMode: 'auto',
            liveText: '',
            chips: [],
            includeAllStatuses: true
        };
        this.rebuildItemsIndex();

        if (typeof window.applyCombinedFilters === 'function') window.applyCombinedFilters();
        if (typeof window.applyPracaServicesFilters === 'function') window.applyPracaServicesFilters();
        if (typeof window.applyEmergenciaServicesFilters === 'function') window.applyEmergenciaServicesFilters();

        if (window.SmartSearchEngine && typeof window.SmartSearchEngine.toRemoteFilters === 'function') {
            const remote = window.SmartSearchEngine.toRemoteFilters(this.smartSearchState);
            const remoteKey = JSON.stringify({
                protocolo: remote.protocolo,
                protocolPrefix: remote.protocolPrefix,
                plaqueta: remote.plaqueta,
                material: remote.material,
                problema: remote.problema,
                dataInicio: remote.dataInicio,
                dataFim: remote.dataFim
            });
            if (remoteKey !== this._lastRemoteSmartKey) {
                this._lastRemoteSmartKey = remoteKey;
                clearTimeout(this._remoteSmartTimer);
                this._remoteSmartTimer = setTimeout(() => {
                    this.loadCompletedTablePaged(1);
                }, 420);
            } else {
                this.applySmartFilterOnCompletedTable();
            }
        } else {
            this.applySmartFilterOnCompletedTable();
        }

        this.updateAuditoriaSmartSummary();
    }

    clearRowHighlight(row) {
        if (!row) return;
        const marks = row.querySelectorAll('mark.smart-search-mark');
        marks.forEach(m => {
            const parent = m.parentNode;
            if (!parent) return;
            parent.replaceChild(document.createTextNode(m.textContent || ''), m);
            parent.normalize();
        });
    }

    highlightRowElement(row, hlTerms) {
        this.clearRowHighlight(row);
        const engine = window.SmartSearchEngine;
        if (!row || !engine || !hlTerms) return;

        const allTerms = Array.from(new Set(
            Object.values(hlTerms)
                .flat()
                .map(t => engine.cleanStr(t))
                .filter(t => t && t.length >= 2)
        ));
        if (allTerms.length === 0) return;

        const tds = row.querySelectorAll('td:not(.col-audit):not(.td-checkbox-rota)');
        tds.forEach(td => {
            const walker = document.createTreeWalker(td, NodeFilter.SHOW_TEXT, {
                acceptNode(node) {
                    if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
                    const p = node.parentElement;
                    if (!p) return NodeFilter.FILTER_REJECT;
                    if (p.closest('select, option, script, style, .audit-badge, mark')) return NodeFilter.FILTER_REJECT;
                    return NodeFilter.FILTER_ACCEPT;
                }
            });
            const textNodes = [];
            let n;
            while ((n = walker.nextNode())) textNodes.push(n);

            textNodes.forEach(tNode => {
                const raw = tNode.nodeValue;
                const html = engine.highlightText(raw, allTerms);
                if (html !== engine.escapeHtml(raw)) {
                    const span = document.createElement('span');
                    span.innerHTML = html;
                    const frag = document.createDocumentFragment();
                    while (span.firstChild) frag.appendChild(span.firstChild);
                    tNode.parentNode.replaceChild(frag, tNode);
                }
            });
        });
    }

    matchesSmartSearchRow(row) {
        if (!this.isSmartSearchActive()) {
            this.clearRowHighlight(row);
            return true;
        }

        const engine = window.SmartSearchEngine;
        const rowId = (row.getAttribute('data-id') || row.getAttribute('data-protocolo') || '').trim().toUpperCase();
        const item = rowId ? this._itemsByIdMap.get(rowId) : null;

        if (item) {
            const res = engine.matchItem(item, this.smartSearchState);
            if (res.matched) {
                this.highlightRowElement(row, res.highlightTermsByField);
                return true;
            }
            this.clearRowHighlight(row);
            return false;
        }

        // Fallback if item is not in index map
        const txt = engine.cleanStr(row.textContent || '');
        const live = engine.cleanStr(this.smartSearchState.liveText || '');
        const chipOk = (this.smartSearchState.chips || []).every(c => txt.includes(engine.cleanStr(c.value)));
        const liveOk = !live || live.split(/\s+/).every(t => txt.includes(t));
        const matched = chipOk && liveOk;
        if (!matched) this.clearRowHighlight(row);
        return matched;
    }

    applySmartFilterOnCompletedTable() {
        const rows = document.querySelectorAll('#completed-services-table tbody tr:not(#no-completed-results)');
        let visibleCount = 0;
        const smartActive = this.isSmartSearchActive();

        rows.forEach(row => {
            if (row.querySelector('.animate-spin')) return;
            const show = smartActive ? this.matchesSmartSearchRow(row) : (this.clearRowHighlight(row), true);
            row.style.display = show ? '' : 'none';
            if (show) visibleCount++;
        });

        const noRow = document.getElementById('no-completed-results');
        if (noRow && rows.length > 0) {
            noRow.classList.toggle('hidden', visibleCount > 0);
        }
        return visibleCount;
    }

    updateAuditoriaSmartSummary() {
        const summaryEl = document.getElementById('auditoria-smart-summary');
        if (!summaryEl) return;

        if (!this.isSmartSearchActive()) {
            summaryEl.classList.add('hidden');
            summaryEl.innerHTML = '';
            return;
        }

        const engine = window.SmartSearchEngine;
        const smart = this.smartSearchState || {};
        const badgesHtml = [];

        (smart.chips || []).forEach(c => {
            const m = engine.MODES[c.mode] || engine.MODES.auto;
            const prefixLabel = c.mode === 'auto' ? 'Filtro' : m.shortLabel;
            badgesHtml.push(`
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${m.chipClass}">
                    <span class="material-symbols-outlined text-[13px]">${m.icon}</span>
                    <span class="opacity-75">${prefixLabel}:</span>
                    <span class="font-bold">${engine.escapeHtml(c.label)}</span>
                    <button type="button" onclick="window.smartSearchBar?.removeChip('${c.id}')" class="ml-0.5 hover:bg-black/10 rounded cursor-pointer flex items-center" title="Remover filtro">
                        <span class="material-symbols-outlined text-[13px]">close</span>
                    </button>
                </span>
            `);
        });

        if (smart.liveText && smart.liveText.trim()) {
            const intent = engine.detectQueryIntent(smart.liveText, smart.activeMode);
            const modeTitle = intent.detectedMode && engine.MODES[intent.detectedMode]
                ? engine.MODES[intent.detectedMode].shortLabel
                : 'Auto';
            badgesHtml.push(`
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${intent.pillClass}">
                    <span class="material-symbols-outlined text-[13px]">${intent.icon}</span>
                    <span>${engine.escapeHtml(modeTitle)}:</span>
                    <span class="font-bold">"${engine.escapeHtml(smart.liveText.trim())}"</span>
                </span>
            `);
        }

        const countVisible = (sel, excludeSel) => {
            const rows = document.querySelectorAll(`${sel} tbody tr:not(${excludeSel})`);
            let c = 0;
            rows.forEach(r => {
                if (r.style.display !== 'none' && !r.querySelector('.animate-spin')) c++;
            });
            return c;
        };

        const cDiv = countVisible('#os-table', '#no-audit-results');
        const cPraca = countVisible('#praca-services-table', '#no-praca-results');
        const cCompPage = countVisible('#completed-services-table', '#no-completed-results');
        const cCompTotal = (this.completedPagination && typeof this.completedPagination.total === 'number')
            ? this.completedPagination.total
            : cCompPage;
        const cEmg = countVisible('#emergencia-services-table', '#no-emergencia-results');

        const remote = typeof engine.toRemoteFilters === 'function' ? engine.toRemoteFilters(smart) : { hasClientOnlyCriteria: false };
        const compLabel = remote.hasClientOnlyCriteria
            ? `Concluídos: ${cCompPage} (pág.)`
            : `Concluídos: ${cCompTotal.toLocaleString('pt-BR')}`;

        summaryEl.classList.remove('hidden');
        summaryEl.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2.5">
                <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span class="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-secondary shrink-0">
                        <span class="material-symbols-outlined text-[15px]">filter_alt</span>
                        <span>Filtrando nas 4 tabelas:</span>
                    </span>
                    ${badgesHtml.join('')}
                </div>
                <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button type="button" onclick="document.getElementById('os-table')?.scrollIntoView({behavior:'smooth', block:'nearest'})" class="px-2 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${cDiv > 0 ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100' : 'bg-surface-container-high text-on-surface-variant border-outline-variant/50'}">Divergências: ${cDiv}</button>
                    <button type="button" onclick="document.getElementById('praca-services-table')?.scrollIntoView({behavior:'smooth', block:'nearest'})" class="px-2 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${cPraca > 0 ? 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100' : 'bg-surface-container-high text-on-surface-variant border-outline-variant/50'}">Praças: ${cPraca}</button>
                    <button type="button" onclick="document.getElementById('completed-services-table')?.scrollIntoView({behavior:'smooth', block:'nearest'})" class="px-2 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${cCompPage > 0 ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' : 'bg-surface-container-high text-on-surface-variant border-outline-variant/50'}">${compLabel}</button>
                    <button type="button" onclick="document.getElementById('emergencia-services-table')?.scrollIntoView({behavior:'smooth', block:'nearest'})" class="px-2 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${cEmg > 0 ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' : 'bg-surface-container-high text-on-surface-variant border-outline-variant/50'}">Emergenciais: ${cEmg}</button>
                    <button type="button" onclick="window.smartSearchBar?.clear()" class="ml-1 text-[11px] font-semibold text-error hover:underline cursor-pointer">Limpar busca</button>
                </div>
            </div>
        `;
    }


    isItemDivergent(item) {
        if (!item || item.isDireto) return false;
        // OSs Rejeitadas/Recusadas exigem obrigatoriamente avaliação na Auditoria
        if (item.normalizedStatus === 'rejeitada') return true;

        if (this.isManutentorUser()) {
            // Para manutentor, exclui: Outra plaqueta próxima, Anexo Plaqueta Divergente, Anexo Faltante e Reincidência 30d
            return Boolean(
                item.isProblemaDivergente ||
                item.isPlaquetaDivergente ||
                item.isQuantidadeDivergente ||
                item.isDistanciaAcima100m ||
                item.isPlaquetaProblematica ||
                item.isMaterialDivergente ||
                item.isProblemaExterno
            );
        }
        return Boolean(item.hasDivergence);
    }



    syncHeaderTooltips() {
        const rules = window.ChamadoModel ? window.ChamadoModel.AUDIT_RULES : [];
        if (!rules || !rules.length) return;

        const ths = document.querySelectorAll('th.th-vertical[data-col]');
        ths.forEach(th => {
            const dataCol = th.getAttribute('data-col');
            const colIdx = parseInt(dataCol, 10) - 3;
            if (colIdx >= 0 && colIdx < rules.length) {
                const rule = rules[colIdx];
                th.setAttribute('title', `Aponta SIM quando: ${rule.explicacao}`);
                th.setAttribute('data-audit-explicacao', rule.explicacao);
                const tooltipBody = th.querySelector('.header-tooltip div:last-child');
                if (tooltipBody) {
                    tooltipBody.innerHTML = rule.explicacao;
                }
            }
        });
        this.setupGlobalAuditTooltip();
    }

    bindAuditoriaEvents() {
        if (window.smartSearchBar && typeof window.smartSearchBar.getState === 'function') {
            this.smartSearchState = window.smartSearchBar.getState();
        } else {
            const searchInput = document.getElementById('search-input');
            if (searchInput) {
                searchInput.addEventListener('input', (e) => {
                    if (typeof window.applyCombinedFilters === 'function') {
                        window.applyCombinedFilters();
                    }
                });
            }
        }

        // Event delegation for table row clicks
        const osTable = document.getElementById('os-table');
        if (osTable) {
            osTable.addEventListener('click', (e) => {
                if (e.target.closest('button, select, input, a')) return;
                const row = e.target.closest('tr[data-id]');
                if (row) {
                    const id = row.getAttribute('data-id');
                    if (id && typeof window.abrirDetalhesOSModal === 'function') {
                        window.abrirDetalhesOSModal(id);
                    }
                }
            });
        }
    }

    async loadDataAuditoria() {
        try {
            // Garante pré-carregamento das configurações para aplicar a whitelist nos modelos
            if (window.ConfiguracoesService && typeof window.ConfiguracoesService.obterConfiguracoes === 'function') {
                try {
                    await window.ConfiguracoesService.obterConfiguracoes();
                } catch(eCfg) {
                    console.warn('[OSController] Falha ao pré-carregar configurações de whitelist:', eCfg);
                }
            }

            // Pré-carrega catálogo de materiais com prazos de garantia para o motor de reincidência
            if (window.MateriaisService && typeof window.MateriaisService.listarMateriais === 'function') {
                try {
                    await window.MateriaisService.listarMateriais(false);
                } catch (eMat) {
                    console.warn('[OSController] Falha ao pré-carregar catálogo de materiais:', eMat);
                }
            }

            // Carrega tabela de pedidos de reavaliação (gestor) ou mapa de status (manutentor)
            if (window.prorrogacoesController) {
                if (this.isManutentorUser()) {
                    window.prorrogacoesController.carregarStatusManutentor();
                } else {
                    window.prorrogacoesController.carregarTabelaReavaliacoesGestor();
                }
            }

            let rawList = await this.service.getAuditoriaChamadosList();
            const ModelClass = (typeof window !== 'undefined' && window.ChamadoModel) ? window.ChamadoModel : (typeof ChamadoModel !== 'undefined' ? ChamadoModel : null);
            this.chamadosList = (rawList || []).map(item => {
                if (ModelClass && !(item instanceof ModelClass)) {
                    const inst = typeof ModelClass.fromRow === 'function' ? ModelClass.fromRow(item) : new ModelClass(item);
                    if (item.audit) inst.audit = item.audit;
                    return inst;
                }
                return item;
            });
            window.chamadosListCache = this.chamadosList;
            
            // Filter for CONCLUDED OSs ('concluida') and REJECTED OSs ('rejeitada' which require audit evaluation)
            // Reopened OSs ('aberta') are excluded even if they retain a past data_conclusao timestamp.
            this.concludedList = this.chamadosList.filter(item => 
                !item.travadaPagamento && (item.normalizedStatus === 'concluida' || item.normalizedStatus === 'rejeitada')
            );

            // Ordenar da data mais antiga para a mais nova (ascendente)
            this.concludedList.sort((a, b) => {
                const getTime = (item) => {
                    if (item.dataConclusao && !isNaN(new Date(item.dataConclusao).getTime())) return new Date(item.dataConclusao).getTime();
                    if (item.dataAbertura && !isNaN(new Date(item.dataAbertura).getTime())) return new Date(item.dataAbertura).getTime();
                    return 0;
                };
                return getTime(a) - getTime(b);
            });

            // Separação entre Praças, Demandas Emergenciais (Atendimento Direto) e Viário Concluídas
            this.emergenciaServicesList = this.chamadosList.filter(item => item.isDireto);
            this.pracaServicesList = this.chamadosList.filter(item => item.isPraca && !item.isDireto);
            this.viariaConcludedList = this.concludedList.filter(item => item.normalizedStatus === 'concluida' && !item.isPraca && !item.isDireto);

            // Calcula reincidência dinâmica por componente dentro do prazo de garantia configurado no catálogo (OS Viária)
            await this.processarReincidenciasGarantia(this.concludedList);

            // Ordenar Praças por data (ascendente)
            this.pracaServicesList.sort((a, b) => {
                const getTime = (item) => {
                    if (item.dataConclusao && !isNaN(new Date(item.dataConclusao).getTime())) return new Date(item.dataConclusao).getTime();
                    if (item.dataInicio && !isNaN(new Date(item.dataInicio).getTime())) return new Date(item.dataInicio).getTime();
                    if (item.dataAbertura && !isNaN(new Date(item.dataAbertura).getTime())) return new Date(item.dataAbertura).getTime();
                    return 0;
                };
                return getTime(a) - getTime(b);
            });

            this.auditDivergentList = this.concludedList.filter(item => this.isItemDivergent(item));

            console.log(`✅ [OSController] ${this.concludedList.length} OSs concluídas encontradas. (${this.pracaServicesList.length} Praças, ${this.emergenciaServicesList.length} Emergenciais, ${this.viariaConcludedList.length} Viárias Concluídas, ${this.auditDivergentList.length} com divergências 'S')`);

            this.updateKPIsAuditoria(this.concludedList);
            this.rebuildItemsIndex();
            this.renderOSTable(this.auditDivergentList);
            this.renderPracaTable(this.pracaServicesList);
            this.renderCompletedTable(this.viariaConcludedList);
            this.renderEmergenciaTable(this.emergenciaServicesList);

            // Re-apply filter logic if available
            if (typeof window.applyCombinedFilters === 'function') {
                window.applyCombinedFilters();
            }
            if (typeof window.applyPracaServicesFilters === 'function') {
                window.applyPracaServicesFilters();
            }
            if (typeof window.applyEmergenciaServicesFilters === 'function') {
                window.applyEmergenciaServicesFilters();
            }
            if (typeof window.applyCompletedServicesFilters === 'function') {
                window.applyCompletedServicesFilters();
            }
            this.updateAuditoriaSmartSummary();
        } catch (err) {
            console.error('❌ [OSController] Erro ao carregar dados de auditoria:', err);
        }
    }

    async processarReincidencias30Dias(concludedList = [], opcoes = {}) {
        return this.processarReincidenciasGarantia(concludedList, opcoes);
    }

    async processarReincidenciasGarantia(concludedList = [], opcoes = {}) {
        if (!Array.isArray(concludedList) || concludedList.length === 0) return;

        // Passo 1: garantir catálogo carregado via window.MateriaisService
        const matSvc = (typeof window !== 'undefined' && window.MateriaisService) ? window.MateriaisService : null;
        if (!matSvc || typeof matSvc.listarMateriais !== 'function' || typeof matSvc.construirIndiceGarantia !== 'function' || typeof matSvc.resolverComponenteMaterial !== 'function') {
            console.warn('⚠️ [OSController] MateriaisService indisponível ou incompleto. Zerando flags de reincidência.');
            concludedList.forEach(c => {
                if (c) {
                    c._isReincidencia30d = false;
                    c._reincidencia30dInfo = null;
                }
            });
            return;
        }

        let catalogo = [];
        try {
            catalogo = await matSvc.listarMateriais(false);
        } catch (eCat) {
            console.warn('⚠️ [OSController] Falha ao carregar catálogo de materiais para reincidência:', eCat);
            catalogo = [];
        }

        const indice = matSvc.construirIndiceGarantia(Array.isArray(catalogo) ? catalogo : []);

        // Passo 2 (Decisão 1A): nenhum material possui garantia configurada (> 0)
        if (!indice || !indice.maxGarantiaDias || indice.maxGarantiaDias <= 0) {
            concludedList.forEach(c => {
                if (c) {
                    c._isReincidencia30d = false;
                    c._reincidencia30dInfo = null;
                }
            });
            return;
        }

        // Passo 3: deduplicar por protocolo || id mantendo a versão _isEnriched e isolar OSs Viárias
        const uniqueMap = new Map();
        concludedList.forEach(c => {
            if (!c) return;
            const key = String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase();
            if (key) {
                if (!uniqueMap.has(key) || c._isEnriched) {
                    uniqueMap.set(key, c);
                }
            }
        });
        const osList = Array.from(uniqueMap.values());

        osList.forEach(it => {
            if (it.isPraca || it.isDireto || it.normalizedStatus === 'cancelada') {
                it._isReincidencia30d = false;
                it._reincidencia30dInfo = null;
            }
        });

        const viariasList = osList.filter(it => !it.isPraca && !it.isDireto && it.normalizedStatus !== 'cancelada');
        if (viariasList.length === 0) return;

        // Passo 4: helpers internos
        const isPlaquetaValida = (val) => {
            if (!val || typeof val !== 'string') return false;
            const clean = val.trim().toUpperCase();
            if (!clean || clean === '---' || clean === 'NULL' || clean === 'UNDEFINED' || clean === 'NÃO INFORMADA' || clean === 'NAO INFORMADA') return false;
            if (clean.includes('FOTOS') || clean.includes('COMPLEMENTAR')) return false;
            return true;
        };

        const getTimestampOS = (item) => {
            if (item.dataConclusao && !isNaN(new Date(item.dataConclusao).getTime())) {
                return new Date(item.dataConclusao).getTime();
            }
            if (item.dataFechamento && !isNaN(new Date(item.dataFechamento).getTime())) {
                return new Date(item.dataFechamento).getTime();
            }
            if (item.dataAbertura && !isNaN(new Date(item.dataAbertura).getTime())) {
                return new Date(item.dataAbertura).getTime();
            }
            return 0;
        };

        const resolverListaMateriais = (rawMats) => {
            if (!rawMats) return [];
            let itens = [];
            if (Array.isArray(rawMats)) {
                itens = rawMats;
            } else if (typeof rawMats === 'string') {
                const trimmed = rawMats.trim();
                if (!trimmed) return [];
                let parsedJson = null;
                if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                    try {
                        parsedJson = JSON.parse(trimmed);
                    } catch (e) {
                        parsedJson = null;
                    }
                }
                if (parsedJson !== null) {
                    itens = Array.isArray(parsedJson) ? parsedJson : [parsedJson];
                } else if (trimmed.includes('|')) {
                    itens = trimmed.split('|').map(s => s.trim()).filter(Boolean);
                } else if (typeof ChamadoModel !== 'undefined' && typeof ChamadoModel.parseMaterialsList === 'function') {
                    itens = ChamadoModel.parseMaterialsList(trimmed);
                } else {
                    itens = trimmed.split(/[,;]/).map(s => s.trim()).filter(Boolean);
                }
            } else if (typeof rawMats === 'object') {
                itens = [rawMats];
            }

            const porDesc = new Map();
            for (const m of itens) {
                if (!m) continue;
                const comp = matSvc.resolverComponenteMaterial(m, indice);
                if (!comp || !comp.descNorm) continue;

                const existente = porDesc.get(comp.descNorm);
                const exataAtual = (typeof comp.garantiaDiasExata === 'number' && comp.garantiaDiasExata > 0) ? comp.garantiaDiasExata : 0;
                const exataExistente = (existente && typeof existente.garantiaDiasExata === 'number' && existente.garantiaDiasExata > 0) ? existente.garantiaDiasExata : 0;
                if (!existente || exataAtual > exataExistente) {
                    porDesc.set(comp.descNorm, comp);
                }
            }
            return Array.from(porDesc.values());
        };

        const coletarPlaquetasOSFallback = (item) => {
            const set = new Set();
            if (item.pontosDetalhados && Array.isArray(item.pontosDetalhados)) {
                item.pontosDetalhados.forEach(p => {
                    if (!p) return;
                    const plq = p.plaquetaFinal || p.plaqueta_final || p.plaqueta;
                    if (isPlaquetaValida(plq)) set.add(String(plq).trim().toUpperCase());
                });
            }
            if (isPlaquetaValida(item.plaquetaFinal)) {
                set.add(String(item.plaquetaFinal).trim().toUpperCase());
            }
            return Array.from(set);
        };

        const extrairReparosViariosOS = (item) => {
            const eventos = [];
            const protStr = String(item.protocolo || item.id || '').trim();
            const tsFallback = getTimestampOS(item);
            const dataFallback = item.formattedDateConclusaoShort || (tsFallback ? new Date(tsFallback).toLocaleDateString('pt-BR') : '');

            const fechamentosAtivos = (item.fechamentosList && Array.isArray(item.fechamentosList))
                ? item.fechamentosList.filter(f => f && !f.desconsiderado)
                : [];

            if (fechamentosAtivos.length > 0) {
                const plaquetasFallbackOS = coletarPlaquetasOSFallback(item);
                fechamentosAtivos.forEach(f => {
                    const plqsFechamento = new Set();
                    const ptsList = [];
                    if (Array.isArray(f.fotos)) ptsList.push(...f.fotos);
                    if (Array.isArray(f.pontos)) ptsList.push(...f.pontos);
                    ptsList.forEach(p => {
                        if (p && typeof p === 'object') {
                            const plq = p.plaqueta || p.plaqueta_final || p.plaquetaFinal;
                            if (isPlaquetaValida(plq)) plqsFechamento.add(String(plq).trim().toUpperCase());
                        }
                    });

                    let comps = resolverListaMateriais(f.materiais);
                    if (comps.length === 0) {
                        comps = resolverListaMateriais(item.materiaisConsolidados);
                    }

                    let plqsUsar = Array.from(plqsFechamento);
                    if (plqsUsar.length === 0 && comps.length > 0) {
                        plqsUsar = plaquetasFallbackOS;
                    }

                    const rawDtF = f.data_fechamento || f.dataFechamento;
                    const dtF = rawDtF ? new Date(rawDtF) : null;
                    const ts = (dtF && !isNaN(dtF.getTime())) ? dtF.getTime() : tsFallback;
                    const dataStr = (dtF && !isNaN(dtF.getTime())) ? dtF.toLocaleDateString('pt-BR') : dataFallback;

                    if (ts > 0 && plqsUsar.length > 0 && comps.length > 0) {
                        plqsUsar.forEach(plq => {
                            eventos.push({
                                plaqueta: plq,
                                timestamp: ts,
                                protocolo: protStr,
                                dataStr,
                                componentes: comps
                            });
                        });
                    }
                });
            } else {
                const plqs = coletarPlaquetasOSFallback(item);
                const comps = resolverListaMateriais(item.materiaisConsolidados);
                if (tsFallback > 0 && plqs.length > 0 && comps.length > 0) {
                    plqs.forEach(plq => {
                        eventos.push({
                            plaqueta: plq,
                            timestamp: tsFallback,
                            protocolo: protStr,
                            dataStr: dataFallback,
                            componentes: comps
                        });
                    });
                }
            }

            return eventos;
        };

        // Passo 5: extrair reparos, coletar plaquetas com garantia e consultar RPC/cache
        const reparosPorOS = new Map();
        const plaquetasParaConsultar = new Set();
        let minTsAtual = Infinity;

        viariasList.forEach(item => {
            const eventos = extrairReparosViariosOS(item);
            reparosPorOS.set(item, eventos);
            eventos.forEach(ev => {
                if (!ev.plaqueta || !ev.timestamp) return;
                if (ev.componentes.some(c => c.garantiaMaxDias > 0)) {
                    plaquetasParaConsultar.add(ev.plaqueta);
                    if (ev.timestamp < minTsAtual) {
                        minTsAtual = ev.timestamp;
                    }
                }
            });
        });

        if (plaquetasParaConsultar.size > 0) {
            const dataCorteIso = (minTsAtual !== Infinity && minTsAtual > 0)
                ? new Date(minTsAtual - (indice.maxGarantiaDias + 2) * 86400000).toISOString()
                : null;

            if (!this._historicoReincidenciaCache) {
                this._historicoReincidenciaCache = new Map();
            }
            if (!opcoes.usarHistoricoEmCache) {
                this._historicoReincidenciaCache.clear();
                this._historicoReincidenciaDataCorte = dataCorteIso;
            }

            const prevCorteMs = this._historicoReincidenciaDataCorte ? new Date(this._historicoReincidenciaDataCorte).getTime() : Infinity;
            const novoCorteMs = dataCorteIso ? new Date(dataCorteIso).getTime() : 0;
            const corteMaisAntigo = !this._historicoReincidenciaDataCorte
                || (dataCorteIso && novoCorteMs < prevCorteMs)
                || (!dataCorteIso && Boolean(this._historicoReincidenciaDataCorte));

            const plaquetasArr = Array.from(plaquetasParaConsultar);
            const plaquetasBuscar = (opcoes.usarHistoricoEmCache && !corteMaisAntigo)
                ? plaquetasArr.filter(plq => !this._historicoReincidenciaCache.has(plq))
                : plaquetasArr;

            if (plaquetasBuscar.length > 0 && this.service && typeof this.service.getHistoricoReincidenciaPlaquetas === 'function') {
                try {
                    const rowsRpc = await this.service.getHistoricoReincidenciaPlaquetas(plaquetasBuscar, dataCorteIso);
                    plaquetasBuscar.forEach(plq => {
                        if (corteMaisAntigo || !this._historicoReincidenciaCache.has(plq)) {
                            this._historicoReincidenciaCache.set(plq, []);
                        }
                    });
                    if (Array.isArray(rowsRpc)) {
                        rowsRpc.forEach(row => {
                            const plq = String(row?.plaqueta || '').trim().toUpperCase();
                            if (!isPlaquetaValida(plq)) return;
                            if (!this._historicoReincidenciaCache.has(plq)) {
                                this._historicoReincidenciaCache.set(plq, []);
                            }
                            this._historicoReincidenciaCache.get(plq).push({
                                protocolo: row.protocolo,
                                data_fechamento: row.data_fechamento,
                                plaqueta: plq,
                                materiais: row.materiais
                            });
                        });
                    }
                    if (corteMaisAntigo || !this._historicoReincidenciaDataCorte) {
                        this._historicoReincidenciaDataCorte = dataCorteIso;
                    }
                } catch (eRpc) {
                    console.warn('⚠️ [OSController] Erro ao buscar histórico de reincidência via RPC:', eRpc);
                }
            }
        }

        // Passo 6: combinar registros da RPC com registros locais das OSs viárias
        const registrosPorPlaqueta = new Map();
        const vistosEvento = new Set();

        const adicionarRegistro = (plq, prot, ts, dataStr, componentes) => {
            if (!isPlaquetaValida(plq) || !ts || !Array.isArray(componentes) || componentes.length === 0) return;
            const protStr = String(prot || '').trim();
            const protLimpo = protStr.replace(/^#/, '').trim().toUpperCase();
            if (!protLimpo) return;

            const chaveEvento = `${plq}__${protLimpo}__${Math.floor(ts / 60000)}`;
            if (vistosEvento.has(chaveEvento)) return;
            vistosEvento.add(chaveEvento);

            if (!registrosPorPlaqueta.has(plq)) {
                registrosPorPlaqueta.set(plq, []);
            }
            registrosPorPlaqueta.get(plq).push({
                protocolo: protStr,
                protLimpo,
                timestamp: ts,
                dataStr: dataStr || new Date(ts).toLocaleDateString('pt-BR'),
                componentes
            });
        };

        viariasList.forEach(item => {
            const eventos = reparosPorOS.get(item) || [];
            eventos.forEach(ev => {
                adicionarRegistro(ev.plaqueta, ev.protocolo, ev.timestamp, ev.dataStr, ev.componentes);
            });
        });

        if (this._historicoReincidenciaCache) {
            plaquetasParaConsultar.forEach(plq => {
                const cachedRows = this._historicoReincidenciaCache.get(plq) || [];
                cachedRows.forEach(r => {
                    const dt = r.data_fechamento ? new Date(r.data_fechamento) : null;
                    const ts = (dt && !isNaN(dt.getTime())) ? dt.getTime() : 0;
                    if (!ts) return;
                    const componentes = resolverListaMateriais(r.materiais);
                    if (componentes.length === 0) return;
                    adicionarRegistro(plq, r.protocolo, ts, dt.toLocaleDateString('pt-BR'), componentes);
                });
            });
        }

        registrosPorPlaqueta.forEach(lista => {
            lista.sort((a, b) => a.timestamp - b.timestamp);
        });

        // Passo 7: calcular reincidências por componente dentro do prazo de garantia
        viariasList.forEach(item => {
            const meuProt = String(item.protocolo || item.id || '').replace(/^#/, '').trim().toUpperCase();
            const eventos = reparosPorOS.get(item) || [];
            const encontradasMap = new Map();

            for (const ev of eventos) {
                if (!ev.timestamp || !ev.plaqueta) continue;
                const historico = registrosPorPlaqueta.get(ev.plaqueta) || [];
                if (historico.length === 0) continue;

                for (const compAtual of ev.componentes) {
                    if (!compAtual || !(compAtual.garantiaMaxDias > 0)) continue;

                    for (const anterior of historico) {
                        if (anterior.protLimpo === meuProt) continue;
                        const diffMs = ev.timestamp - anterior.timestamp;
                        if (diffMs <= 0) continue;

                        const compAnterior = anterior.componentes.find(ca => ca.descNorm === compAtual.descNorm);
                        if (!compAnterior) continue;

                        const garantiaDias = (compAnterior.garantiaDiasExata > 0 ? compAnterior.garantiaDiasExata : null)
                            ?? (compAtual.garantiaDiasExata > 0 ? compAtual.garantiaDiasExata : null)
                            ?? Math.max(compAnterior.garantiaMaxDias || 0, compAtual.garantiaMaxDias || 0);

                        if (garantiaDias > 0 && diffMs <= garantiaDias * 86400000) {
                            const dedupKey = `${ev.plaqueta}__${compAtual.descNorm}__${anterior.protLimpo}`;
                            const diasAtras = Math.max(1, Math.round(diffMs / 86400000));
                            const existente = encontradasMap.get(dedupKey);
                            if (!existente || diffMs < existente._diffMs) {
                                encontradasMap.set(dedupKey, {
                                    plaqueta: ev.plaqueta,
                                    material: compAtual.descricaoCanon || compAtual.nomeOriginal,
                                    materialAnterior: compAnterior.nomeOriginal || compAnterior.descricaoCanon,
                                    garantiaDias: garantiaDias,
                                    protocoloAnterior: anterior.protocolo,
                                    dataAnterior: anterior.dataStr,
                                    diasAtras: diasAtras,
                                    _diffMs: diffMs
                                });
                            }
                        }
                    }
                }
            }

            const reincidenciasEncontradas = Array.from(encontradasMap.values())
                .sort((a, b) => a.diasAtras - b.diasAtras)
                .map(({ _diffMs, ...rest }) => rest);

            item._isReincidencia30d = reincidenciasEncontradas.length > 0;
            item._reincidencia30dInfo = reincidenciasEncontradas.length > 0 ? reincidenciasEncontradas : null;
        });

        // Propaga resultado caso concludedList contenha instâncias duplicadas do mesmo protocolo
        concludedList.forEach(c => {
            if (!c) return;
            const key = String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase();
            const canon = uniqueMap.get(key);
            if (canon && canon !== c) {
                c._isReincidencia30d = canon._isReincidencia30d;
                c._reincidencia30dInfo = canon._reincidencia30dInfo;
            }
        });
    }

    updateKPIsAuditoria(auditList = []) {
        const metrics = this.service.calculateAuditoriaMetrics(auditList);

        const totalCard = document.getElementById('kpi-total-auditadas');
        const divCard = document.getElementById('kpi-com-divergencias');
        const confCard = document.getElementById('kpi-em-conformidade');
        const rateCard = document.getElementById('kpi-taxa-conformidade');

        if (totalCard) totalCard.textContent = metrics.totalAuditadas;
        if (divCard) divCard.textContent = metrics.comDivergencias;
        if (confCard) confCard.textContent = metrics.emConformidade;
        if (rateCard) rateCard.textContent = metrics.conformityRate;
    }


    /**
     * Renders main Audit Table rows (Filtered strictly for Concluded OSs with at least one 'S' divergence)
     */
    renderOSTable(auditList = null) {
        const tbody = document.querySelector('#os-table tbody');
        if (!tbody) return;

        const listToUse = (Array.isArray(auditList) && auditList.length > 0) 
            ? auditList 
            : (this.auditDivergentList || (this.concludedList ? this.concludedList.filter(item => this.isItemDivergent(item)) : []));

        // Filter strictly for items that have at least one 'S' divergence flag
        const divergentOnly = listToUse.filter(item => this.isItemDivergent(item));

        const activeCount = (window.activeAuditCols && Array.isArray(window.activeAuditCols)) ? window.activeAuditCols.length : 11;
        const isAuditColsHidden = document.getElementById('os-table')?.classList.contains('hide-audit-cols') || activeCount === 0;
        const colspanVal = (5 + activeCount).toString();

        // Keep empty state row
        const emptyRowHtml = `
            <tr id="no-audit-results" class="${divergentOnly.length === 0 ? '' : 'hidden'}">
                <td colspan="${colspanVal}" class="py-8 text-center text-on-surface-variant/70 font-medium bg-surface-container-lowest">
                    <div class="flex flex-col items-center justify-center gap-1.5">
                        <span class="material-symbols-outlined text-[24px] text-on-surface-variant/40">filter_alt_off</span>
                        <span class="text-xs">Nenhuma ordem de serviço com divergência (S) encontrada para auditoria.</span>
                        <button class="text-secondary font-label-md text-xs hover:underline mt-0.5 cursor-pointer" onclick="clearAllFilters()">Limpar todos os filtros</button>
                    </div>
                </td>
            </tr>
        `;

        const rowsHtml = divergentOnly.map(item => this.createAuditRowHtml(item)).join('');
        tbody.innerHTML = emptyRowHtml + rowsHtml;

        // Se a função de visibilidade de colunas estiver carregada, reaplica para ocultar as desmarcadas
        if (typeof window.applyAuditColsVisibility === 'function') {
            window.applyAuditColsVisibility();
        }

        window.MobileTableCards?.enhanceAndSync?.('os-table');
    }

    /**
     * Generates HTML string for single audit row
     */
    createAuditRowHtml(item) {
        const addressLines = item.addressPointsFinais || item.addressPoints || item.addressPointsIniciais;
        let locationDisplayHtml = '';

        if (addressLines.length > 1) {
            const firstLine = addressLines[0];
            const extraCount = addressLines.length - 1;
            const extraLinesHtml = addressLines.slice(1).map((line, idx) => `
                <button onclick="window.abrirMapaPonto('${item.id}', ${idx + 1}, event)" class="inline-flex items-center gap-1.5 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors w-full min-w-0" title="Clique para abrir no mapa Mapbox">
                    <span class="material-symbols-outlined text-[16px] text-secondary/80 group-hover/loc:scale-110 transition-transform flex-shrink-0">location_on</span>
                    <span class="font-medium truncate group-hover/loc:underline" title="${line}">${line}</span>
                </button>
            `).join('');

            locationDisplayHtml = `
                <div class="flex flex-col gap-1 w-full text-left">
                    <div class="flex items-center gap-1 min-w-0 w-full">
                        <button onclick="window.abrirMapaPonto('${item.id}', 0, event)" class="inline-flex items-center gap-1 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors flex-1 min-w-0" title="Clique para abrir no mapa Mapbox">
                            <span class="material-symbols-outlined text-[16px] text-secondary group-hover/loc:scale-110 transition-transform flex-shrink-0">location_on</span>
                            <span class="font-medium truncate group-hover/loc:underline" title="${firstLine}">${firstLine}</span>
                        </button>
                        <button class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10.5px] font-bold bg-secondary/10 text-secondary hover:bg-secondary/20 transition-all flex-shrink-0 cursor-pointer border border-secondary/20" onclick="toggleInlinePoints(this, ${extraCount}, event)" title="Expandir/Recolher pontos">
                            <span class="btn-text">+${extraCount}</span>
                            <span class="material-symbols-outlined text-[14px] btn-icon">expand_more</span>
                        </button>
                    </div>
                    <div class="extra-points hidden flex-col gap-1 pt-1 border-t border-outline-variant/30 text-on-surface-variant font-normal text-xs transition-all w-full">
                        ${extraLinesHtml}
                    </div>
                </div>
            `;
        } else {
            const pointText = addressLines[0] || 'Ponto não informado';
            locationDisplayHtml = `
                <button onclick="window.abrirMapaPonto('${item.id}', 0, event)" class="inline-flex items-center gap-1 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors w-full min-w-0" title="Clique para abrir no mapa Mapbox">
                    <span class="material-symbols-outlined text-[16px] text-secondary group-hover/loc:scale-110 transition-transform flex-shrink-0">location_on</span>
                    <span class="font-medium truncate group-hover/loc:underline" title="${pointText}">${pointText}</span>
                </button>
            `;
        }

        const rules = window.ChamadoModel ? window.ChamadoModel.AUDIT_RULES : [];

        const distM = (item.distanciaCalculadaMetros !== undefined && item.distanciaCalculadaMetros !== null) 
            ? item.distanciaCalculadaMetros 
            : (window.ChamadoModel ? window.ChamadoModel.calcularDistanciaMetros(item.coordenadaInicial, item.coordenadaReparo) : null);
        const distTitle = (distM !== null && !isNaN(distM)) ? `Distância Abertura -> Reparo: ${Math.round(distM)} metros` : 'Distância não calculada';

        const getDivergenceSummaryHtml = (ruleIdx) => {
            const esc = (t) => {
                if (t === null || t === undefined) return '';
                return String(t)
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;');
            };

            const makeCompareHtml = (iniLabel, iniVal, finLabel, finVal, extraNote = '') => `
                <div class="flex flex-col gap-1.5 text-[11px] leading-tight">
                    <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40">
                        <span class="text-[10px] uppercase font-bold text-inverse-on-surface/70 block mb-0.5">${iniLabel}:</span>
                        <span class="font-medium text-amber-200 break-words">${esc(iniVal || 'Não informado')}</span>
                    </div>
                    <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40">
                        <span class="text-[10px] uppercase font-bold text-inverse-on-surface/70 block mb-0.5">${finLabel}:</span>
                        <span class="font-medium text-emerald-300 break-words">${esc(finVal || 'Não informado')}</span>
                    </div>
                    ${extraNote ? `<div class="text-[10.5px] text-inverse-on-surface/85 italic pt-0.5">${extraNote}</div>` : ''}
                </div>
            `;

            switch(ruleIdx) {
                case 0: // Problema Divergente
                    return makeCompareHtml('Abertura (Cadastrado)', item.problemaInicial, 'Conclusão (Constatado)', item.problemaEncontrado);

                case 1: // Plaqueta Divergente
                    return makeCompareHtml('Plaqueta Abertura', item.plaquetaInicial, 'Plaqueta Conclusão', item.plaquetaFinal);

                case 2: // Quantidade Divergente
                    return makeCompareHtml('Qtd. Abertura', `${item.qtdInicial || 1} ponto(s)`, 'Qtd. Conclusão', `${item.qtdFinal || 1} ponto(s)`);

                case 3: // Distância > 100m
                    const distTxt = distM !== null && !isNaN(distM) ? `${Math.round(distM)} metros` : (item.formattedDistancia || 'Distância superior a 100m');
                    return `
                        <div class="flex flex-col gap-1.5 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40">
                                <span class="text-[10px] uppercase font-bold text-rose-400 block mb-0.5">Distância Medida:</span>
                                <span class="font-bold text-amber-300 text-xs">${esc(distTxt)}</span>
                            </div>
                            <div class="p-1 rounded bg-inverse-surface/60 text-[10px] text-inverse-on-surface/85">
                                Limite permitido: <strong>100 metros</strong> entre a abertura e a realização do serviço.
                            </div>
                        </div>
                    `;

                case 4: // Plaqueta Próxima
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40">
                                <span class="text-[10px] uppercase font-bold text-amber-400 block mb-0.5">Proximidade Detectada:</span>
                                <span class="text-inverse-on-surface">Existe outra plaqueta cadastrada a <strong>menos de 20 metros</strong> desta localização.</span>
                            </div>
                        </div>
                    `;

                case 5: // Plaqueta Problemática
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40">
                                <span class="text-[10px] uppercase font-bold text-rose-400 block mb-0.5">Plaqueta: ${esc(item.plaquetaFinal || item.plaquetaInicial || 'Não informada')}</span>
                                <span class="text-inverse-on-surface">Consta duplicada ou possui histórico recorrente recente na base.</span>
                            </div>
                        </div>
                    `;

                case 6: // Anexo Plaqueta Divergente
                    const ocrTxt = item.textoAuditoriaOCR ? `Texto IA detectado: "${esc(item.textoAuditoriaOCR)}"` : '';
                    return makeCompareHtml('Plaqueta Informada', item.plaquetaFinal || item.plaquetaInicial, 'Foto / Evidência', ocrTxt || 'Incompatível com a plaqueta informada', 'A imagem anexada da plaqueta divergiu da informação digitada.');

                case 7: // Anexo Faltante
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40">
                                <span class="text-[10px] uppercase font-bold text-amber-400 block mb-0.5">Evidências Pendentes:</span>
                                <span class="text-inverse-on-surface">Algum dos anexos obrigatórios (panorâmica, antes ou depois) não foi enviado.</span>
                            </div>
                        </div>
                    `;

                case 8: // Material Divergente
                    const matList = (item.materialsList && item.materialsList.length > 0) 
                        ? item.materialsList 
                        : (item.formattedMaterialUtilizado ? [item.formattedMaterialUtilizado] : ['Mais de um material informado']);
                    const matItemsHtml = matList.map(m => `<li class="font-medium text-amber-200 leading-snug py-0.5">${esc(m)}</li>`).join('');
                    
                    const ptsCount = (item.pontosDetalhados && Array.isArray(item.pontosDetalhados)) ? item.pontosDetalhados.length : 0;
                    const numPtsReparados = Math.max(1, ptsCount, Number(item.qtdFinal) || 0, Number(item.qtdInicial) || 0);
                    
                    const isPraca = Boolean(item.isPraca);
                    const analise = (typeof item.analiseMaterialDivergente === 'object') ? item.analiseMaterialDivergente : null;

                    let rodapeHtml = '';
                    if (analise && analise.hasDivergence && analise.reasons && analise.reasons.length > 0) {
                        const motivosHtml = analise.reasons.map(r => `<li>${esc(r)}</li>`).join('');
                        rodapeHtml = `
                            <div class="p-2 rounded bg-rose-950/90 border border-rose-800/80 text-[10.5px] text-rose-200">
                                <div class="font-bold text-rose-300 mb-1 flex items-center gap-1">
                                    <span class="material-symbols-outlined text-[15px]">warning</span>
                                    Divergência detectada pela Whitelist/Regras:
                                </div>
                                <ul class="list-disc list-inside space-y-0.5">
                                    ${motivosHtml}
                                </ul>
                            </div>
                        `;
                    } else if (isPraca) {
                        rodapeHtml = `
                            <div class="p-1 rounded bg-inverse-surface/60 text-[10px] text-inverse-on-surface/85">
                                Praça Pública: materiais e componentes autorizados conforme catálogo, sem limitação unitária por ponto.
                            </div>
                        `;
                    } else {
                        rodapeHtml = `
                            <div class="p-1 rounded bg-inverse-surface/60 text-[10px] text-inverse-on-surface/85">
                                Regra OS Viária: apenas materiais autorizados na Whitelist contratual e respeitando os tetos configurados para <strong>${numPtsReparados} ${numPtsReparados > 1 ? 'pontos' : 'ponto'}</strong>.
                            </div>
                        `;
                    }

                    return `
                        <div class="flex flex-col gap-1.5 text-[11px] leading-tight">
                            <div class="p-2 rounded bg-inverse-surface/90 border border-outline/40 flex items-center justify-between">
                                <span class="text-[10px] uppercase font-bold text-inverse-on-surface/70">Pontos Reparados:</span>
                                <span class="px-2 py-0.5 rounded font-bold text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                    ${numPtsReparados} ${numPtsReparados > 1 ? 'pontos' : 'ponto'}
                                </span>
                            </div>

                            <div class="p-2 rounded bg-inverse-surface/90 border border-outline/40">
                                <span class="text-[10px] uppercase font-bold text-inverse-on-surface/70 block mb-1">Materiais Utilizados:</span>
                                <ul class="list-disc list-inside space-y-1 break-words">
                                    ${matItemsHtml}
                                </ul>
                            </div>

                            ${rodapeHtml}
                        </div>
                    `;

                case 9: // Problema Externo
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40">
                                <span class="text-[10px] uppercase font-bold text-inverse-on-surface/70 block mb-0.5">Problema Encontrado:</span>
                                <span class="font-medium text-rose-300 break-words">${esc(item.problemaEncontrado || 'Não informado')}</span>
                            </div>
                            <div class="text-[10px] text-inverse-on-surface/85">Necessita de intervenção da concessionária externa (CPFL).</div>
                        </div>
                    `;

                case 10: // Reincidência dentro da Garantia
                    const infoList = item.reincidencia30dInfo || [];
                    const fmtGarantia = (dias) => (window.MateriaisService && typeof window.MateriaisService.formatarGarantia === 'function')
                        ? window.MateriaisService.formatarGarantia(dias)
                        : `${dias}d`;
                    const itemsHtml = infoList.map(r => `
                        <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40 mb-1 last:mb-0">
                            <div class="flex items-center justify-between gap-1 mb-0.5">
                                <span class="text-[10px] uppercase font-bold text-rose-400">Plaqueta: ${esc(r.plaqueta)}</span>
                                <span class="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">${r.diasAtras}d / Gar. ${esc(fmtGarantia(r.garantiaDias))}</span>
                            </div>
                            <div class="text-[10.5px] font-semibold text-amber-200 mb-0.5">${esc(r.material || 'Componente')}</div>
                            <div class="text-inverse-on-surface/85 text-[10.5px]">OS Anterior: <strong>${esc(r.protocoloAnterior)}</strong> (${esc(r.dataAnterior || 'Data não informada')})</div>
                        </div>
                    `).join('');

                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="text-[10px] uppercase font-bold text-amber-400 mb-0.5">Reincidência dentro da Garantia:</div>
                            ${itemsHtml || '<div class="p-1.5 rounded bg-inverse-surface/90 text-inverse-on-surface/85">Componente trocado novamente dentro da garantia configurada.</div>'}
                        </div>
                    `;

                case 11: // Poste/Plaqueta Divergente
                    let postePlaqVinculada = '';
                    let plaqInformada = item.plaquetaFinal || item.plaquetaInicial || '';
                    if (item.pontosDetalhados && item.pontosDetalhados.length > 0) {
                        for (const pt of item.pontosDetalhados) {
                            if (pt.postePlaquetaVinculada || pt.poste_plaqueta_vinculada) {
                                postePlaqVinculada = pt.postePlaquetaVinculada || pt.poste_plaqueta_vinculada;
                                if (pt.plaquetaFinal || pt.plaqueta) plaqInformada = pt.plaquetaFinal || pt.plaqueta;
                                break;
                            }
                        }
                    }
                    if (!postePlaqVinculada && item.rawPontosFinal && Array.isArray(item.rawPontosFinal)) {
                        for (const pt of item.rawPontosFinal) {
                            if (pt && pt.poste_plaqueta_vinculada) {
                                postePlaqVinculada = pt.poste_plaqueta_vinculada;
                                if (pt.plaqueta) plaqInformada = pt.plaqueta;
                                break;
                            }
                        }
                    }
                    return makeCompareHtml(
                        'Plaqueta do Poste Selecionado', 
                        postePlaqVinculada || 'Plaqueta A (Vinculada)', 
                        'Plaqueta Digitada pelo Técnico', 
                        plaqInformada || 'Plaqueta B', 
                        'O poste aéreo clicado pelo operador já possuía uma plaqueta vinculada diferente da digitada.'
                    );

                case 12: // OS Rejeitada
                    const motivoRej = (
                        item.justificativaStatus
                        || item.raw?.justificativa_status
                        || item.rawRow?.justificativa_status
                        || item.motivo_rejeicao
                        || item.motivoAprovacao
                        || item.motivo
                        || ''
                    ).trim() || 'Motivo não informado';
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40">
                                <span class="text-[10px] uppercase font-bold text-rose-400 block mb-0.5">Status: Rejeitada / Recusada</span>
                                <span class="text-inverse-on-surface">Motivo: <strong>${esc(motivoRej)}</strong></span>
                            </div>
                            <div class="text-[10px] text-inverse-on-surface/85">Esta OS foi rejeitada e requer avaliação detalhada em auditoria.</div>
                        </div>
                    `;

                case 13: // Sessão > 6h (Exclusivo Praças)
                    const sessoesExcedentes = item.sessoesAcima6hInfo || [];
                    const sessoesDetalhesHtml = sessoesExcedentes.map(s => {
                        const durH = (s.duracao_minutos / 60).toFixed(1);
                        return `
                            <div class="p-1 rounded bg-inverse-surface/80 border border-outline/30 flex items-center justify-between text-[10.5px]">
                                <span>Sessão #${s.numero || 1} (${s.inicioStr || 'Início'} às ${s.fimStr || 'Fim'})</span>
                                <strong class="text-rose-400 font-bold">${durH}h (${s.duracao_minutos} min)</strong>
                            </div>
                        `;
                    }).join('');
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-inverse-surface/90 border border-outline/40">
                                <span class="text-[10px] uppercase font-bold text-amber-400 block mb-0.5">Alerta de Duração de Sessão</span>
                                <div class="text-inverse-on-surface">Esta praça possui <strong>${sessoesExcedentes.length} sessão(ões)</strong> com duração superior a 6 horas contínuas.</div>
                            </div>
                            <div class="flex flex-col gap-1 mt-0.5">
                                ${sessoesDetalhesHtml}
                            </div>
                        </div>
                    `;

                default:
                    return '';
            }
        };

        const isPracaItem = Boolean(item.isPraca);
        const renderBadge = (isTrue, ruleIdx, titleAttr = '') => {
            // Regra: Colunas exclusivas de OS viária (0: Problema Div, 1: Plaqueta Div, 2: Qtd Div, 4: Plaqueta Próxima, 5: Plaqueta Problemática, 6: Anexo Plaqueta Div)
            // Caso seja praça, a linha não deve nem aparecer S ou N, deve ficar em branco.
            const viariaOnlyCols = [0, 1, 2, 4, 5, 6];
            if (isPracaItem && viariaOnlyCols.includes(ruleIdx)) {
                return '';
            }

            // Regra: Colunas exclusivas de Praça (13: Sessão > 6h?)
            // Se NÃO for praça, deve ficar em branco (não se aplica a OS viária)
            if (!isPracaItem && ruleIdx === 13) {
                return '';
            }

            if (!isTrue) {
                return `<span class="audit-badge audit-n" ${titleAttr ? `title="${titleAttr}"` : ''}>N</span>`;
            }
            const rule = (rules && ruleIdx >= 0 && ruleIdx < rules.length) ? rules[ruleIdx] : null;
            const label = rule ? rule.label : 'Critério Disparado';
            const safeLabel = label ? label.replace(/"/g, '&quot;') : '';
            const summaryHtml = getDivergenceSummaryHtml(ruleIdx);
            
            let b64Attr = '';
            let safeSummary = '';
            if (summaryHtml) {
                try {
                    b64Attr = `data-audit-html-b64="${btoa(unescape(encodeURIComponent(summaryHtml)))}"`;
                } catch(e) {
                    safeSummary = summaryHtml.replace(/"/g, '&quot;');
                }
            } else if (rule && rule.explicacao) {
                safeSummary = rule.explicacao.replace(/"/g, '&quot;');
            }
            const combinedTitle = titleAttr ? `${titleAttr} | Critério: ${label}` : `Critério: ${label}`;

            return `<span class="audit-badge audit-s cursor-help" ${b64Attr ? b64Attr : (safeSummary ? `data-audit-explicacao="${safeSummary}"` : '')} data-audit-title="Critério: ${safeLabel}" title="${combinedTitle}" onclick="event.stopPropagation()">S</span>`;
        };

        const isCompleted = item.isAuditoriaConcluida;
        const isModoRotaAtivo = !!(window.modoSelecaoRotaAuditoria);
        const rawCoord = item.coordenadaReparo || item.coordenadaInicial;
        const coordPair = window.ChamadoModel ? window.ChamadoModel.formatCoordPair(rawCoord) : { lat: 0, lng: 0 };
        const lat = coordPair.lat || 0;
        const lng = coordPair.lng || 0;
        const isChecked = !!(window.selectedOSsParaRota && window.selectedOSsParaRota.has(item.protocolo || item.id));
        const firstAddr = (addressLines && addressLines[0]) ? addressLines[0].replace(/"/g, '&quot;') : '';
        const safeTecnico = (item.tecnico || item.operadorFinalizacao || '').replace(/"/g, '&quot;');
        const safeProb = (item.problemaEncontrado || item.problemaInicial || '').replace(/"/g, '&quot;');
        const safePlaq = (item.plaquetaFinal || item.plaquetaInicial || '').replace(/"/g, '&quot;');

        const checkboxTdHtml = `
            <td class="td-checkbox-rota ${isModoRotaAtivo ? '' : 'hidden'} py-3 px-2 text-center align-middle" onclick="event.stopPropagation()">
                <input type="checkbox" class="chk-item-rota-auditoria w-4 h-4 text-emerald-600 rounded border-outline-variant focus:ring-emerald-500 cursor-pointer" 
                    ${isChecked ? 'checked' : ''}
                    data-id="${item.id}"
                    data-protocolo="${item.protocolo}"
                    data-lat="${lat}"
                    data-lng="${lng}"
                    data-endereco="${firstAddr}"
                    data-tecnico="${safeTecnico}"
                    data-problema="${safeProb}"
                    data-plaqueta="${safePlaq}"
                    data-data="${item.formattedDateConclusaoShort || ''}"
                    onchange="window.toggleItemRotaAuditoria(this, event)" />
            </td>
        `;

        const isRejeitadaItem = Boolean(item.isRejeitada || item.normalizedStatus === 'rejeitada');

        return `
            <tr class="border-b border-outline-variant hover:bg-surface-container-low transition-all duration-200 cursor-pointer group hover:shadow-[0_2px_8px_-2px_rgba(0,0,0,0.1)] hover:-translate-y-[1px] relative z-0 hover:z-10 bg-surface-container-lowest align-middle ${isCompleted ? 'opacity-70' : ''}" data-id="${item.protocolo || item.id}" data-completed="${isCompleted}" data-rejeitada="${isRejeitadaItem}" onclick="window.abrirDetalhesOSModal('${item.protocolo || item.id}')">
                ${checkboxTdHtml}
                <td class="py-3 px-4 font-medium whitespace-nowrap truncate align-middle text-on-surface">${item.protocolo}</td>
                <td class="py-3 px-3 text-on-surface-variant whitespace-nowrap truncate align-middle">${item.formattedDateConclusaoShort || item.formattedDateAberturaShort || ''}</td>
                <td class="py-3 px-4 whitespace-nowrap truncate align-middle">${locationDisplayHtml}</td>
                
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="0">${renderBadge(item.isProblemaDivergente, 0)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="1">${renderBadge(item.isPlaquetaDivergente, 1)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="2">${renderBadge(item.isQuantidadeDivergente, 2)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="3">${renderBadge(item.isDistanciaAcima100m, 3, distTitle)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="4">${renderBadge(item.isOutraPlaquetaProxima, 4)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="5">${renderBadge(item.isPlaquetaProblematica, 5)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="6">${renderBadge(item.isPrecisaAnexarFoto, 6)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="7">${renderBadge(item.isAnexoFaltante, 7)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="8">${renderBadge(item.isMaterialDivergente, 8)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="9">${renderBadge(item.isProblemaExterno, 9)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="10">${renderBadge(item.isReincidencia30d, 10)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="11">${renderBadge(item.isPostePlaquetaDivergente, 11)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="12">${renderBadge(isRejeitadaItem, 12)}</td>
                <td class="col-audit py-3 px-1 text-center align-middle border-l border-outline-variant/20" data-audit-col="13">${renderBadge(item.isSessaoAcima6h, 13)}</td>
                
                <td class="py-3 px-3 whitespace-nowrap truncate text-center align-middle border-l border-outline-variant/20">
                    <div class="flex items-center justify-center gap-1 action-buttons">
                        ${this.isManutentorUser() ? `
                            <span class="text-[11px] text-on-surface-variant/40 font-medium" title="Apenas administradores podem concluir auditoria">—</span>
                        ` : `
                            <button class="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600 hover:text-amber-700 transition-colors cursor-pointer" onclick="window.osController?.corrigirPlaquetaOS('${item.protocolo || item.id}', event)" title="Corrigir Plaqueta / Coordenada / Poste">
                                <span class="material-symbols-outlined text-[18px]">edit_location_alt</span>
                            </button>
                            ${isCompleted ? `
                            <button class="p-1.5 rounded-lg hover:bg-surface-container-low text-on-surface-variant hover:text-on-surface transition-colors btn-uncomplete cursor-pointer" onclick="desfazerAuditoria(this, event)" title="Desfazer Auditoria">
                                <span class="material-symbols-outlined text-[18px]">undo</span>
                            </button>
                            ` : `
                            <button class="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-600 hover:text-emerald-700 transition-colors btn-complete cursor-pointer" onclick="concluirAuditoria(this, event)" title="Concluir Auditoria">
                                <span class="material-symbols-outlined text-[18px]">check_circle</span>
                            </button>
                            `}
                        `}
                    </div>
                </td>
            </tr>
        `;
    }

    /**
     * Renders Completed Services Table for Praças ('P')
     */
    /**
     * Renders Completed Services Table for Praças ('P')
     */
    renderPracaTable(auditList = null) {
        const tbody = document.querySelector('#praca-services-table tbody');
        if (!tbody) return;

        const listToUse = (Array.isArray(auditList) && auditList.length > 0)
            ? auditList
            : (this.pracaServicesList || []);

        const emptyRowHtml = `
            <tr id="no-praca-results" class="${listToUse.length === 0 ? '' : 'hidden'}">
                <td colspan="7" class="py-8 text-center text-on-surface-variant/70 font-medium bg-surface-container-lowest">
                    <div class="flex flex-col items-center justify-center gap-1.5">
                        <span class="material-symbols-outlined text-[24px] text-on-surface-variant/40">filter_alt_off</span>
                        <span class="text-xs">Nenhum serviço em praça encontrado.</span>
                        <button class="text-secondary font-label-md text-xs hover:underline mt-0.5 cursor-pointer" onclick="clearAllPracaFilters()">Limpar filtros de praça</button>
                    </div>
                </td>
            </tr>
        `;

        const rowsHtml = listToUse.map(item => this.createCompletedRowHtml(item, true)).join('');
        tbody.innerHTML = emptyRowHtml + rowsHtml;

        // Update count badge
        const badge = document.getElementById('praca-badge-count');
        if (badge) {
            badge.textContent = `${listToUse.length} Registros`;
        }

        window.MobileTableCards?.enhanceAndSync?.('praca-services-table');
    }

    /**
     * Renders Completed Services Table rows using Finalization/Conclusao data
     */
    /**
     * Carrega serviços concluídos (viário) de forma paginada do Supabase sem limitação de 45 dias
     */
    async loadCompletedTablePaged(page = 1) {
        if (!this.service || typeof this.service.getCompletedViariaChamadosPaged !== 'function') {
            console.warn('⚠️ [OSController] getCompletedViariaChamadosPaged não disponível');
            return;
        }

        this.completedPagination.isLoading = true;
        this.completedPagination.page = page;
        this.renderCompletedTableLoading();

        try {
            const remoteSmart = (this.isSmartSearchActive() && window.SmartSearchEngine && typeof window.SmartSearchEngine.toRemoteFilters === 'function')
                ? window.SmartSearchEngine.toRemoteFilters(this.smartSearchState)
                : { protocolo: '', protocolPrefix: '', plaqueta: '', material: '', problema: '', dataInicio: null, dataFim: null };

            // Obter valores atuais dos filtros da interface (mesclando filtros de coluna com a Smart Search Bar)
            const protocolo = (window.compProtocolSearchQuery || '').trim() || remoteSmart.protocolo || '';
            const protocolPrefix = window.compProtocolPrefix || remoteSmart.protocolPrefix || '';
            const plaqueta = (window.compPlaquetaSearchQuery || '').trim() || remoteSmart.plaqueta || '';
            const material = (window.compMaterialSearchQuery || '').trim() || remoteSmart.material || '';
            const colProblema = (window.compActiveProblemFilter && window.compActiveProblemFilter.length === 1 && window.compActiveProblemFilter[0] !== 'all')
                ? window.compActiveProblemFilter[0]
                : '';
            const problema = colProblema || remoteSmart.problema || '';

            // Filtros de Data
            let dataInicio = null;
            let dataFim = null;
            if (typeof window.getCompActiveDateRange === 'function') {
                const range = window.getCompActiveDateRange();
                if (range) {
                    dataInicio = range.startIso;
                    dataFim = range.endIso;
                }
            }
            if (!dataInicio && !dataFim && (remoteSmart.dataInicio || remoteSmart.dataFim)) {
                dataInicio = remoteSmart.dataInicio;
                dataFim = remoteSmart.dataFim;
            }

            const res = await this.service.getCompletedViariaChamadosPaged({
                page: this.completedPagination.page,
                pageSize: this.completedPagination.pageSize,
                protocolo,
                protocolPrefix,
                plaqueta,
                material,
                problema,
                dataInicio,
                dataFim
            });

            this.completedPagination.items = res.data || [];
            this.completedPagination.total = res.total || 0;
            this.completedPagination.totalPages = res.totalPages || 1;
            this.completedPagination.page = res.page || page;

            this.rebuildItemsIndex();
            // Renderiza tabela com os dados recebidos
            this.renderCompletedTable(this.completedPagination.items, false);
            this.renderCompletedPaginationControls();
            this.applySmartFilterOnCompletedTable();
            this.updateAuditoriaSmartSummary();
        } catch (err) {
            console.error('❌ [OSController] Erro ao carregar página de serviços concluídos:', err);
            this.renderCompletedTable([], false);
            this.renderCompletedPaginationControls();
        } finally {
            this.completedPagination.isLoading = false;
        }
    }

    renderCompletedTableLoading() {
        const tbody = document.querySelector('#completed-services-table tbody');
        if (!tbody) return;
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="py-12 text-center text-on-surface-variant font-medium bg-surface-container-lowest">
                    <div class="flex flex-col items-center justify-center gap-2">
                        <div class="w-7 h-7 border-3 border-secondary/30 border-t-secondary rounded-full animate-spin"></div>
                        <span class="text-xs text-on-surface-variant/80">Carregando serviços finalizados do banco de dados...</span>
                    </div>
                </td>
            </tr>
        `;
    }

    renderCompletedPaginationControls() {
        const container = document.getElementById('completed-pagination-controls');
        if (!container) return;

        const { page, totalPages, total, pageSize } = this.completedPagination;

        if (total === 0) {
            container.innerHTML = `
                <div class="flex items-center justify-between w-full px-4 py-3 text-xs text-on-surface-variant bg-surface-container-low/50 border-t border-outline-variant rounded-b-lg">
                    <span>Nenhum registro encontrado</span>
                    <span>Página 0 de 0</span>
                </div>
            `;
            return;
        }

        const startIdx = (page - 1) * pageSize + 1;
        const endIdx = Math.min(page * pageSize, total);

        let paginationButtonsHtml = '';
        const maxVisibleButtons = 5;
        let startPage = Math.max(1, page - Math.floor(maxVisibleButtons / 2));
        let endPage = Math.min(totalPages, startPage + maxVisibleButtons - 1);
        if (endPage - startPage + 1 < maxVisibleButtons) {
            startPage = Math.max(1, endPage - maxVisibleButtons + 1);
        }

        if (startPage > 1) {
            paginationButtonsHtml += `<button type="button" onclick="window.irParaPaginaServicosConcluidos(1)" class="px-2.5 py-1 text-xs rounded border border-outline-variant/60 bg-surface-container-high hover:bg-secondary/15 hover:text-secondary font-medium transition-colors cursor-pointer">1</button>`;
            if (startPage > 2) {
                paginationButtonsHtml += `<span class="px-1 text-on-surface-variant text-xs">...</span>`;
            }
        }

        for (let p = startPage; p <= endPage; p++) {
            const isActive = p === page;
            const activeCls = isActive 
                ? 'bg-secondary text-on-secondary font-bold border-secondary shadow-2xs' 
                : 'bg-surface-container-high hover:bg-secondary/15 hover:text-secondary text-on-surface border-outline-variant/60 font-medium cursor-pointer';
            paginationButtonsHtml += `<button type="button" onclick="window.irParaPaginaServicosConcluidos(${p})" class="px-2.5 py-1 text-xs rounded border ${activeCls} transition-colors">${p}</button>`;
        }

        if (endPage < totalPages) {
            if (endPage < totalPages - 1) {
                paginationButtonsHtml += `<span class="px-1 text-on-surface-variant text-xs">...</span>`;
            }
            paginationButtonsHtml += `<button type="button" onclick="window.irParaPaginaServicosConcluidos(${totalPages})" class="px-2.5 py-1 text-xs rounded border border-outline-variant/60 bg-surface-container-high hover:bg-secondary/15 hover:text-secondary font-medium transition-colors cursor-pointer">${totalPages}</button>`;
        }

        container.innerHTML = `
            <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 w-full px-3 sm:px-4 py-3 bg-surface-container-low/50 border-t border-outline-variant rounded-b-lg">
                <div class="flex flex-wrap items-center justify-between sm:justify-start gap-2 sm:gap-3 text-xs text-on-surface-variant">
                    <span>Exibindo <strong>${startIdx}–${endIdx}</strong> de <strong>${total.toLocaleString('pt-BR')}</strong> OSs concluídas</span>
                    <span class="hidden sm:inline text-outline-variant">•</span>
                    <div class="flex items-center gap-1.5">
                        <label for="comp-page-size-select" class="text-[11px] text-on-surface-variant">Linhas por página:</label>
                        <select id="comp-page-size-select" onchange="window.alterarTamanhoPaginaServicosConcluidos(this.value)" class="text-xs bg-surface-container-lowest border border-outline-variant rounded px-2 py-0.5 text-on-surface cursor-pointer focus:ring-1 focus:ring-secondary outline-none">
                            <option value="10" ${pageSize === 10 ? 'selected' : ''}>10</option>
                            <option value="20" ${pageSize === 20 ? 'selected' : ''}>20</option>
                            <option value="50" ${pageSize === 50 ? 'selected' : ''}>50</option>
                            <option value="100" ${pageSize === 100 ? 'selected' : ''}>100</option>
                        </select>
                    </div>
                </div>

                <div class="flex items-center justify-between sm:justify-end gap-1.5">
                    <button type="button" onclick="window.irParaPaginaServicosConcluidos(${page - 1})" ${page <= 1 ? 'disabled' : ''} class="inline-flex items-center gap-1 min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs rounded border border-outline-variant/60 bg-surface-container-high hover:bg-secondary/15 hover:text-secondary disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer" title="Página Anterior">
                        <span class="material-symbols-outlined text-[15px]">chevron_left</span>
                        <span>Anterior</span>
                    </button>
                    <div class="hidden sm:flex items-center gap-1">
                        ${paginationButtonsHtml}
                    </div>
                    <span class="sm:hidden text-xs font-semibold text-on-surface tabular-nums">Pág. ${page} de ${totalPages}</span>
                    <button type="button" onclick="window.irParaPaginaServicosConcluidos(${page + 1})" ${page >= totalPages ? 'disabled' : ''} class="inline-flex items-center gap-1 min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1 text-xs rounded border border-outline-variant/60 bg-surface-container-high hover:bg-secondary/15 hover:text-secondary disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer" title="Próxima Página">
                        <span>Próxima</span>
                        <span class="material-symbols-outlined text-[15px]">chevron_right</span>
                    </button>
                </div>
            </div>
        `;
    }

    renderCompletedTable(auditList = null) {
        const tbody = document.querySelector('#completed-services-table tbody');
        if (!tbody) return;

        const listToUse = (Array.isArray(auditList) && auditList.length > 0)
            ? auditList
            : (this.viariaConcludedList || []);

        const emptyRowHtml = `
            <tr id="no-completed-results" class="${listToUse.length === 0 ? '' : 'hidden'}">
                <td colspan="8" class="py-8 text-center text-on-surface-variant/70 font-medium bg-surface-container-lowest">
                    <div class="flex flex-col items-center justify-center gap-1.5">
                        <span class="material-symbols-outlined text-[24px] text-on-surface-variant/40">filter_alt_off</span>
                        <span class="text-xs">Nenhum serviço finalizado encontrado.</span>
                        <button class="text-secondary font-label-md text-xs hover:underline mt-0.5 cursor-pointer" onclick="clearAllCompFilters()">Limpar filtros de serviços</button>
                    </div>
                </td>
            </tr>
        `;

        const rowsHtml = listToUse.map(item => this.createCompletedRowHtml(item, false)).join('');
        tbody.innerHTML = emptyRowHtml + rowsHtml;

        // Update count badge
        const badge = document.getElementById('completed-services-count-badge') || document.querySelector('#completed-services-table')?.closest('.col-span-12')?.querySelector('.px-2\\.5');
        if (badge) {
            const count = (this.completedPagination && this.completedPagination.total > 0) 
                ? this.completedPagination.total 
                : listToUse.length;
            badge.textContent = `${count.toLocaleString('pt-BR')} Registros`;
        }

        window.MobileTableCards?.enhanceAndSync?.('completed-services-table');
    }

    /**
     * Renders Demandas Emergenciais Table (Atendimento Direto)
     */
    renderEmergenciaTable(auditList = null) {
        const tbody = document.querySelector('#emergencia-services-table tbody');
        if (!tbody) return;

        const listToUse = (Array.isArray(auditList) && auditList.length > 0)
            ? auditList
            : (this.emergenciaServicesList || []);

        const emptyRowHtml = `
            <tr id="no-emergencia-results" class="${listToUse.length === 0 ? '' : 'hidden'}">
                <td colspan="7" class="py-8 text-center text-on-surface-variant/70 font-medium bg-surface-container-lowest">
                    <div class="flex flex-col items-center justify-center gap-1.5">
                        <span class="material-symbols-outlined text-[24px] text-amber-500/60">electric_bolt</span>
                        <span class="text-xs">Nenhuma demanda emergencial / atendimento direto encontrado.</span>
                    </div>
                </td>
            </tr>
        `;

        const rowsHtml = listToUse.map(item => this.createEmergenciaRowHtml(item)).join('');
        tbody.innerHTML = emptyRowHtml + rowsHtml;

        // Update count badge
        const badge = document.getElementById('emergencia-badge-count');
        if (badge) {
            badge.textContent = `${listToUse.length} Registros`;
        }

        window.MobileTableCards?.enhanceAndSync?.('emergencia-services-table');
    }

    /**
     * Generates HTML string for single Demandas Emergenciais row
     */
    createEmergenciaRowHtml(item) {
        return this.createCompletedRowHtml(item, false);
    }

    /**
     * Generates HTML string for single completed service row using finalization fields
     */
    createCompletedRowHtml(item, isPraca = false) {
        // Finalization Plaqueta / Praça
        const plaquetaFinal = item.plaquetaFinal || item.plaquetaInicial || 'Não informada';
        const pracaNome = item.pracaNome || item.bairro || item.endereco || plaquetaFinal || 'Praça Pública';
        const col2Text = isPraca ? pracaNome : plaquetaFinal;
        const col2Class = isPraca ? 'text-secondary' : 'text-primary';
        
        // Finalization Coordinate (coordenada_reparo or coordenada_inicial)
        const rawCoord = item.coordenadaReparo || item.coordenadaInicial;
        const coordPair = window.ChamadoModel.formatCoordPair(rawCoord);
        const lat = coordPair.lat;
        const lng = coordPair.lng;

        // Finalization Material (material_utilizado)
        const rawMat = item.materialUtilizado || item.material_utilizado || item.formattedMaterialUtilizado;
        const materialsList = (item.materialsList && Array.isArray(item.materialsList) && item.materialsList.length > 0)
            ? item.materialsList
            : (window.ChamadoModel ? window.ChamadoModel.parseMaterialsList(rawMat) : (rawMat ? [String(rawMat)] : []));
        let materialsDisplayHtml = '';

        if (materialsList.length > 1) {
            const firstMat = materialsList[0];
            const extraCount = materialsList.length - 1;
            const extraMatsHtml = materialsList.slice(1).map(mat => `
                <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11.5px] font-medium bg-surface-container-low/90 text-on-surface-variant border border-outline-variant/50 w-full min-w-0" title="${mat}">
                    <span class="material-symbols-outlined text-[13px] text-on-surface-variant/70 flex-shrink-0">build</span>
                    <span class="truncate">${mat}</span>
                </div>
            `).join('');

            materialsDisplayHtml = `
                <div class="flex flex-col gap-1 w-full text-left">
                    <div class="flex items-center gap-1.5 min-w-0 w-full">
                        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-container-low/90 text-on-surface border border-outline-variant/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] min-w-0 flex-1" title="${firstMat}">
                            <span class="material-symbols-outlined text-[15px] text-on-surface-variant flex-shrink-0">inventory_2</span>
                            <span class="truncate">${firstMat}</span>
                        </span>
                        <button class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-secondary/10 text-secondary hover:bg-secondary/20 transition-all flex-shrink-0 cursor-pointer active:scale-95 border border-secondary/20" onclick="toggleInlinePoints(this, ${extraCount}, event)" title="Expandir/Recolher materiais">
                            <span class="btn-text">+${extraCount}</span>
                            <span class="material-symbols-outlined text-[14px] btn-icon">expand_more</span>
                        </button>
                    </div>
                    <div class="extra-points hidden flex-col gap-1 pt-1 border-t border-outline-variant/30 transition-all w-full">
                        ${extraMatsHtml}
                    </div>
                </div>
            `;
        } else if (materialsList.length === 1) {
            const singleMat = materialsList[0];
            materialsDisplayHtml = `
                <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-container-low/90 text-on-surface border border-outline-variant/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] max-w-full" title="${singleMat}">
                    <span class="material-symbols-outlined text-[15px] text-on-surface-variant flex-shrink-0">inventory_2</span>
                    <span class="truncate">${singleMat}</span>
                </span>
            `;
        } else {
            materialsDisplayHtml = `
                <span class="text-on-surface-variant/70 italic text-xs font-medium">Nenhum material</span>
            `;
        }
        
        // Finalization Quantity (qtd_final)
        const qtdFinal = item.qtdFinal || item.qtdInicial || 1;
        const qtdTdHtml = isPraca ? '' : `<td class="py-3 px-4 text-center font-semibold text-on-surface align-middle">${qtdFinal}</td>`;

        // Finalization Problem (problema_encontrado)
        const selectedProblemVal = item.problemEncontradoSelectValue || item.problemaEncontrado || item.problemaInicial || 'Outros problemas';
        const rawProblemText = item.problemaEncontrado || item.problemaInicial || 'Outros problemas';
        const problemText = (window.ChamadoModel && window.ChamadoModel.formatLocationText) 
            ? window.ChamadoModel.formatLocationText(rawProblemText) 
            : String(rawProblemText).trim();
        const probLower = problemText.toLowerCase();

        let problemBgColor = 'bg-surface-container-high text-on-surface-variant';
        if (probLower.includes('queimada') || probLower.includes('apagada') || probLower.includes('intermitente') || probLower.includes('sem luz')) {
            problemBgColor = 'bg-warning-container text-on-warning-container';
        } else if (probLower.includes('acesa')) {
            problemBgColor = 'bg-secondary-fixed text-on-secondary-fixed-variant';
        } else if (probLower.includes('quebrada') || probLower.includes('braço') || probLower.includes('braco') || probLower.includes('danificada')) {
            problemBgColor = 'bg-orange-100 text-orange-800';
        } else if (probLower.includes('nenhum')) {
            problemBgColor = 'bg-success-container text-on-success-container';
        }

        // Finalization Date (data_conclusao)
        const dateConclusaoText = item.formattedDateConclusaoShort || item.formattedDateShort;

        const distM = (item.distanciaCalculadaMetros !== undefined && item.distanciaCalculadaMetros !== null) 
            ? item.distanciaCalculadaMetros 
            : (window.ChamadoModel ? window.ChamadoModel.calcularDistanciaMetros(item.coordenadaInicial, item.coordenadaReparo) : null);
        let distBadgeTable = '';
        if (distM !== null && !isNaN(distM) && !item.isDireto) {
            const distTxt = distM < 1000 ? `${Math.round(distM)}m` : `${(distM/1000).toFixed(1)}km`;
            const colorCls = distM > 100 ? 'bg-rose-100 text-rose-800 border-rose-200 font-bold' : 'bg-emerald-50 text-emerald-700 border-emerald-200';
            distBadgeTable = `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-mono border ${colorCls} mt-1" title="Distância entre a abertura e o reparo"><span class="material-symbols-outlined text-[11px]">straighten</span>${distTxt}</span>`;
        }

        // Multi-point Repair Coordinates Display
        const coordsList = item.coordenadasReparoList || [];
        let coordsDisplayHtml = '';

        if (coordsList.length > 1) {
            const firstCoord = coordsList[0];
            const extraCoordCount = coordsList.length - 1;

            const extraCoordsHtml = coordsList.slice(1).map((c, idx) => `
                <button onclick="window.abrirMapaPonto('${item.id}', ${c.index !== undefined ? c.index : idx + 1}, event)" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-surface-container-low/90 text-on-surface hover:text-secondary border border-outline-variant/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-secondary/40 transition-all cursor-pointer min-w-0 w-full text-left" title="Abrir Ponto #${(c.index !== undefined ? c.index : idx + 1) + 1} no mapa Mapbox">
                    <span class="material-symbols-outlined text-[15px] text-secondary flex-shrink-0">location_on</span>
                    <span class="truncate font-semibold">${c.lat}, ${c.lng}</span>
                </button>
            `).join('');

            coordsDisplayHtml = `
                <div class="flex flex-col gap-1 w-full text-left">
                    <div class="flex items-center gap-1.5 min-w-0 w-full">
                        <button onclick="window.abrirMapaPonto('${item.id}', ${firstCoord.index || 0}, event)" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-surface-container-low/90 text-on-surface hover:text-secondary border border-outline-variant/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-secondary/40 transition-all cursor-pointer min-w-0 flex-1 text-left" title="Clique para abrir no mapa Mapbox">
                            <span class="material-symbols-outlined text-[15px] text-secondary flex-shrink-0">location_on</span>
                            <span class="truncate font-semibold">${firstCoord.lat}, ${firstCoord.lng}</span>
                            ${distBadgeTable}
                        </button>
                        <button class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-secondary/10 text-secondary hover:bg-secondary/20 transition-all flex-shrink-0 cursor-pointer active:scale-95 border border-secondary/20" onclick="toggleInlinePoints(this, ${extraCoordCount}, event)" title="Expandir/Recolher coordenadas">
                            <span class="btn-text">+${extraCoordCount}</span>
                            <span class="material-symbols-outlined text-[14px] btn-icon">expand_more</span>
                        </button>
                    </div>
                    <div class="extra-points hidden flex-col gap-1 pt-1 border-t border-outline-variant/30 transition-all w-full">
                        ${extraCoordsHtml}
                    </div>
                </div>
            `;
        } else {
            coordsDisplayHtml = `
                <button onclick="window.abrirMapaPonto('${item.id}', 0, event)" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-surface-container-low/90 text-on-surface hover:text-secondary border border-outline-variant/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-secondary/40 transition-all cursor-pointer min-w-0 max-w-full text-left" title="Clique para abrir no mapa Mapbox">
                    <span class="material-symbols-outlined text-[15px] text-secondary flex-shrink-0">location_on</span>
                    <span class="truncate font-semibold">${lat}, ${lng}</span>
                    ${distBadgeTable}
                </button>
            `;
        }

        // Multi-point Plaqueta Display
        const plaquetasList = (item.plaquetasFinalList && item.plaquetasFinalList.length > 0) 
            ? item.plaquetasFinalList 
            : [col2Text];

        let col2TdHtml = '';
        if (!isPraca && plaquetasList.length > 1) {
            const firstPlq = plaquetasList[0];
            const extraPlqCount = plaquetasList.length - 1;

            const extraPlqsHtml = plaquetasList.slice(1).map(plq => `
                <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-primary bg-surface-container-low/90 border border-outline-variant/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] w-full min-w-0" title="${plq}">
                    <span class="material-symbols-outlined text-[15px] text-primary/70 flex-shrink-0">tag</span>
                    <span class="truncate">${plq}</span>
                </div>
            `).join('');

            col2TdHtml = `
                <td class="py-3 px-4 align-middle">
                    <div class="flex flex-col gap-1 w-full text-left">
                        <div class="flex items-center gap-1.5 min-w-0 w-full">
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-primary bg-surface-container-low/90 border border-outline-variant/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] min-w-0 flex-1" title="${firstPlq}">
                                <span class="material-symbols-outlined text-[15px] text-primary/70 flex-shrink-0">tag</span>
                                <span class="truncate">${firstPlq}</span>
                            </span>
                            <button class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-primary/10 text-primary hover:bg-primary/20 transition-all flex-shrink-0 cursor-pointer active:scale-95 border border-primary/20" onclick="toggleInlinePoints(this, ${extraPlqCount}, event)" title="Expandir/Recolher plaquetas">
                                <span class="btn-text">+${extraPlqCount}</span>
                                <span class="material-symbols-outlined text-[14px] btn-icon">expand_more</span>
                            </button>
                        </div>
                        <div class="extra-points hidden flex-col gap-1 pt-1 border-t border-outline-variant/30 transition-all w-full">
                            ${extraPlqsHtml}
                        </div>
                    </div>
                </td>
            `;
        } else if (isPraca) {
            col2TdHtml = `
                <td class="py-3 px-4 align-middle">
                    <button onclick="window.abrirMapaPonto('${item.id}', 0, event)" class="inline-flex items-center gap-1.5 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors w-full min-w-0" title="Clique para abrir a localização no mapa Mapbox">
                        <span class="material-symbols-outlined text-[16px] text-secondary group-hover/loc:scale-110 transition-transform flex-shrink-0">location_on</span>
                        <span class="font-semibold text-secondary truncate group-hover/loc:underline" title="${col2Text}">${col2Text}</span>
                    </button>
                </td>
            `;
        } else {
            col2TdHtml = `
                <td class="py-3 px-4 align-middle">
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-primary bg-surface-container-low/90 border border-outline-variant/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] max-w-full" title="${col2Text}">
                        <span class="material-symbols-outlined text-[15px] text-primary/70 flex-shrink-0">tag</span>
                        <span class="truncate">${col2Text}</span>
                    </span>
                </td>
            `;
        }

        // Protocol Cell
        const protocolTdHtml = `<td class="py-3 px-4 font-medium text-on-surface whitespace-nowrap truncate align-middle">${item.protocolo}</td>`;

        // Status Badge for Praça Services
        let statusBadgeClass = 'bg-surface-container-low text-on-surface-variant border border-outline-variant';
        if (item.normalizedStatus === 'aberto') statusBadgeClass = 'bg-sky-100 text-sky-800 border border-sky-300';
        if (item.normalizedStatus === 'bloqueada') statusBadgeClass = 'bg-amber-100 text-amber-900 border border-amber-300 font-bold';
        if (item.normalizedStatus === 'em_andamento') statusBadgeClass = 'bg-amber-100 text-amber-800 border border-amber-300';
        if (item.statusBadgeLabel === 'Iniciado') statusBadgeClass = 'bg-secondary-fixed text-on-secondary-fixed-variant border border-secondary/40';
        if (item.normalizedStatus === 'concluida') statusBadgeClass = 'bg-success-container text-on-success-container';
        if (item.normalizedStatus === 'cancelada') statusBadgeClass = 'bg-surface-container-high text-on-surface-variant';
        if (item.normalizedStatus === 'rejeitada') statusBadgeClass = 'bg-rose-100 text-rose-800 border border-rose-300';
        if (item.normalizedStatus === 'pendente') statusBadgeClass = 'bg-purple-100 text-purple-800 border border-purple-300';

        const statusBadgeHtml = `
            <span class="status-badge px-3 py-1.5 rounded-full text-label-sm font-label-sm font-semibold inline-block text-center w-[140px] transition-colors ${statusBadgeClass}" data-status="${item.normalizedStatus}">
                ${item.statusBadgeLabel || item.status || 'Concluída'}
            </span>
        `;

        const lastColHtml = isPraca ? `
            <td class="py-3 px-4 whitespace-nowrap truncate align-middle" data-status-value="${item.normalizedStatus}">
                ${statusBadgeHtml}
            </td>
        ` : `
            <td class="py-3 px-4 align-middle">
                ${materialsDisplayHtml}
            </td>
        `;

        const isModoRotaAtivo = !!(window.modoSelecaoRotaAuditoria);
        const isChecked = !!(window.selectedOSsParaRota && window.selectedOSsParaRota.has(item.protocolo || item.id));
        const safeAddr = (item.endereco || item.bairro || '').replace(/"/g, '&quot;');
        const safeTecnico = (item.tecnico || item.operadorFinalizacao || '').replace(/"/g, '&quot;');
        const safeProb = (item.problemaEncontrado || item.problemaInicial || '').replace(/"/g, '&quot;');
        const safePlaq = (item.plaquetaFinal || item.plaquetaInicial || '').replace(/"/g, '&quot;');

        const checkboxTdHtml = `
            <td class="td-checkbox-rota ${isModoRotaAtivo ? '' : 'hidden'} py-3 px-2 text-center align-middle" onclick="event.stopPropagation()">
                <input type="checkbox" class="chk-item-rota-auditoria w-4 h-4 text-emerald-600 rounded border-outline-variant focus:ring-emerald-500 cursor-pointer" 
                    ${isChecked ? 'checked' : ''}
                    data-id="${item.id}"
                    data-protocolo="${item.protocolo}"
                    data-lat="${lat || 0}"
                    data-lng="${lng || 0}"
                    data-endereco="${safeAddr}"
                    data-tecnico="${safeTecnico}"
                    data-problema="${safeProb}"
                    data-plaqueta="${safePlaq}"
                    data-data="${dateConclusaoText || ''}"
                    onchange="window.toggleItemRotaAuditoria(this, event)" />
            </td>
        `;

        return `
            <tr class="border-b border-outline-variant hover:bg-surface-container-low transition-all duration-200 cursor-pointer group hover:shadow-[0_2px_8px_-2px_rgba(0,0,0,0.1)] relative z-0 hover:z-10 bg-surface-container-lowest align-middle" data-id="${item.protocolo || item.id}" onclick="window.abrirDetalhesOSModal('${item.protocolo || item.id}')">
                ${checkboxTdHtml}
                ${protocolTdHtml}
                <td class="py-3 px-4 text-on-surface-variant whitespace-nowrap truncate align-middle font-medium">${dateConclusaoText}</td>
                ${col2TdHtml}
                <td class="py-3 px-4 align-middle">
                    ${coordsDisplayHtml}
                </td>
                <td class="py-3 px-4 whitespace-nowrap truncate align-middle" data-problem-value="${selectedProblemVal}">
                    <span class="px-3 py-1.5 rounded-full text-label-sm font-label-sm font-semibold inline-block text-center w-[160px] ${problemBgColor}">
                        ${problemText}
                    </span>
                </td>
                ${qtdTdHtml}
                ${lastColHtml}
            </tr>
        `;
    }

    /**
     * Persists 'Concluída' audit status for specific OS ID or Protocol
     */
    async concluirAuditoria(idOrProtocol) {
        if (this.isManutentorUser()) {
            console.warn('⛔ [OSController] Ação não permitida para o perfil Manutentor.');
            return null;
        }
        if (!idOrProtocol) return null;
        const cleanVal = String(idOrProtocol).replace(/^#/, '').trim().toUpperCase();
        const item = this.chamadosList.find(c => {
            const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
            const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === cleanVal || cid === cleanVal;
        });

        if (item) {
            item.statusAuditoria = 'Concluída';
            item.dataConclusaoAuditoria = new Date();
        }

        const targetId = (item && item.protocolo) ? item.protocolo : ((item && item.id) ? item.id : idOrProtocol);
        return await this.service.changeAuditoriaStatus(targetId, 'Concluída');
    }

    /**
     * Reverts audit status to 'Pendente' for specific OS ID or Protocol
     */
    async desfazerAuditoria(idOrProtocol) {
        if (!idOrProtocol) return null;
        const cleanVal = String(idOrProtocol).replace(/^#/, '').trim().toUpperCase();
        const item = this.chamadosList.find(c => {
            const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
            const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === cleanVal || cid === cleanVal;
        });

        if (item) {
            item.statusAuditoria = 'Pendente';
            item.dataConclusaoAuditoria = null;
        }

        const targetId = (item && item.protocolo) ? item.protocolo : ((item && item.id) ? item.id : idOrProtocol);
        return await this.service.changeAuditoriaStatus(targetId, 'Pendente');
    }

    /**
     * Abre a Ordem de Serviço selecionada no modal para edição
     */

    // =========================================================================
    // MODAL UNIFICADO DA OS (ORIENTADO AO ESTADO + PERFIL)
    // =========================================================================

    async abrirEdicaoOS(idOrItem, event) {
        if (event && typeof event.stopPropagation === 'function') {
            event.stopPropagation();
        }

        // Se o modal de detalhes estiver aberto, fecha-o para exibir o modal de edição em primeiro plano
        if (typeof window.fecharDetalhesOSModal === 'function') {
            window.fecharDetalhesOSModal();
        }
        const modalDet = document.getElementById('modalDetalhesOSAuditoria');
        if (modalDet) modalDet.classList.add('hidden');

        let item = null;
        if (idOrItem && typeof idOrItem === 'object') {
            item = idOrItem;
        } else {
            const cleanId = String(idOrItem || '').replace(/^#/, '').trim().toUpperCase();
            item = (this.chamadosList || []).find(c => {
                const p = String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase();
                return p === cleanId;
            }) || (this.pendentesList || []).find(c => {
                const p = String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase();
                return p === cleanId;
            }) || (window.chamadosListCache || []).find(c => {
                const p = String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase();
                return p === cleanId;
            });

            if (!item && window.ChamadosRepository) {
                try {
                    const repo = new window.ChamadosRepository();
                    const fetched = await repo.fetchById(cleanId);
                    if (fetched) {
                        const ModelClass = window.ChamadoModel;
                        item = (fetched instanceof ModelClass) ? fetched : (ModelClass && typeof ModelClass.fromRow === 'function' ? ModelClass.fromRow(fetched) : (ModelClass ? new ModelClass(fetched) : fetched));
                    }
                } catch (err) {
                    console.warn('⚠️ [OSController] Erro ao buscar OS para edição via repo:', err);
                }
            }
        }

        if (item && typeof window.abrirModalEditarOS === 'function') {
            window.abrirModalEditarOS(item);
        } else if (typeof window.abrirModalEditarOS === 'function' && idOrItem) {
            window.abrirModalEditarOS(typeof idOrItem === 'object' ? idOrItem : { id: idOrItem, protocolo: idOrItem });
        } else {
            console.warn('⚠️ OS não encontrada para edição:', idOrItem);
        }
    }

    async corrigirPlaquetaOS(protocolo, event) {
        if (event) event.stopPropagation();
        if (typeof window.abrirModalCorrigirPlaquetaOS !== 'function' || !window.__CORRIGIR_PLAQUETA_OS_V3__) {
            await new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = 'js/utils/corrigirPlaquetaOS.js?v=8';
                s.onload = resolve;
                s.onerror = reject;
                document.head.appendChild(s);
            });
        }
        if (typeof window.abrirModalCorrigirPlaquetaOS === 'function') {
            window.abrirModalCorrigirPlaquetaOS(protocolo, async () => {
                if (typeof this.loadData === 'function') await this.loadData(true);
                const modalDetalhes = document.getElementById('modal-detalhes-os');
                if (modalDetalhes && !modalDetalhes.classList.contains('hidden') && typeof this.abrirDetalhesOSModal === 'function') {
                    this.abrirDetalhesOSModal(protocolo);
                }
            });
        }
    }

    setupGlobalAuditTooltip() {
        const isTouchOrMobile = () => (window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches) || window.innerWidth < 768;

        const getOrCreatePopover = () => {
            let popover = document.getElementById('audit-global-popover');
            if (!popover) {
                popover = document.createElement('div');
                popover.id = 'audit-global-popover';
                popover.style.cssText = 'position: fixed; display: none; padding: 12px 16px; background-color: #131b2e; color: #ffffff; font-size: 11px; border-radius: 12px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5), 0 8px 10px -6px rgba(0,0,0,0.5); border: 1px solid #45464d; max-width: 480px; width: max-content; z-index: 999999; pointer-events: none; opacity: 0; transition: opacity 0.15s ease; text-align: left;'; // audit-global-popover
                popover.innerHTML = `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                        <div data-audit-popover-title style="font-weight:700;color:#fbbf24;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;">Aponta SIM quando:</div>
                        <button type="button" id="audit-global-popover-close" aria-label="Fechar detalhes" style="display:none;background:rgba(255,255,255,0.12);color:#ffffff;border:none;border-radius:6px;width:28px;height:28px;align-items:center;justify-content:center;cursor:pointer;font-size:16px;line-height:1;">×</button>
                    </div>
                    <div id="audit-global-popover-text" style="line-height:1.45;font-size:11.5px;font-weight:400;color:#f3f0f2;"></div>
                `;
                document.body.appendChild(popover);
            }
            return popover;
        };

        getOrCreatePopover();

        if (window._globalAuditTooltipBound) return;
        window._globalAuditTooltipBound = true;

        let activeTarget = null;

        const showTooltip = (target, touchMode = false) => {
            let explicacao = target.getAttribute('data-audit-explicacao');
            const b64 = target.getAttribute('data-audit-html-b64');
            if (b64) {
                try {
                    explicacao = decodeURIComponent(escape(atob(b64)));
                } catch(e) {
                    try { explicacao = atob(b64); } catch(e2) {}
                }
            }
            if (!explicacao) return;

            const customTitle = target.getAttribute('data-audit-title') || 'Aponta SIM quando:';

            const popover = getOrCreatePopover();
            const popoverTitle = popover.querySelector('[data-audit-popover-title]') || popover.querySelector('div:first-child');
            const closeBtn = popover.querySelector('#audit-global-popover-close');
            const popoverText = popover.querySelector('#audit-global-popover-text');
            if (!popoverText) return;

            if (popoverTitle) {
                popoverTitle.textContent = customTitle;
            }

            activeTarget = target;
            popoverText.innerHTML = explicacao;

            if (touchMode) {
                if (closeBtn) closeBtn.style.display = 'inline-flex';
                popover.style.pointerEvents = 'auto';
                popover.style.top = 'auto';
                popover.style.bottom = 'calc(72px + env(safe-area-inset-bottom, 0px))';
                popover.style.left = '12px';
                popover.style.right = '12px';
                popover.style.width = 'auto';
                popover.style.minWidth = 'auto';
                popover.style.maxWidth = 'calc(100vw - 24px)';
                popover.style.maxHeight = '60dvh';
                popover.style.overflowY = 'auto';
                popover.style.display = 'block';
                popover.style.opacity = '1';
                return;
            }

            if (closeBtn) closeBtn.style.display = 'none';
            popover.style.pointerEvents = 'none';
            popover.style.bottom = 'auto';
            popover.style.right = 'auto';
            popover.style.width = 'max-content';
            popover.style.maxHeight = 'none';
            popover.style.overflowY = 'visible';

            // Se for material ou conteúdo rico com blocos, permite maior largura lateral (até 540px)
            const isMaterialOrRich = explicacao.includes('Materiais Utilizados') || customTitle.includes('Material');
            if (isMaterialOrRich) {
                popover.style.maxWidth = 'min(540px, 92vw)';
                popover.style.minWidth = window.innerWidth < 640 ? 'auto' : '380px';
            } else if (explicacao.includes('<div')) {
                popover.style.maxWidth = 'min(420px, 90vw)';
                popover.style.minWidth = window.innerWidth < 640 ? 'auto' : '300px';
            } else {
                popover.style.maxWidth = 'min(320px, 85vw)';
                popover.style.minWidth = 'auto';
            }
            popover.style.display = 'block';

            const rect = target.getBoundingClientRect();
            const popoverRect = popover.getBoundingClientRect();

            let top = rect.top - popoverRect.height - 8;
            if (top < 10) {
                top = rect.bottom + 8;
            }

            let left = rect.left + (rect.width / 2) - (popoverRect.width / 2);
            left = Math.max(12, Math.min(window.innerWidth - popoverRect.width - 12, left));

            popover.style.top = `${top}px`;
            popover.style.left = `${left}px`;
            popover.style.opacity = '1';
        };

        const hideTooltip = () => {
            activeTarget = null;
            const popover = document.getElementById('audit-global-popover');
            if (popover) {
                popover.style.opacity = '0';
                setTimeout(() => {
                    if (!activeTarget && popover) {
                        popover.style.display = 'none';
                    }
                }, 150);
            }
        };

        document.addEventListener('mouseover', (e) => {
            if (window.matchMedia && window.matchMedia('(hover: none)').matches) return;
            const card = e.target.closest('[data-audit-explicacao], [data-audit-html-b64]');
            if (card) {
                showTooltip(card, false);
            } else if (activeTarget) {
                hideTooltip();
            }
        });

        document.addEventListener('mouseout', (e) => {
            if (window.matchMedia && window.matchMedia('(hover: none)').matches) return;
            const card = e.target.closest('[data-audit-explicacao], [data-audit-html-b64]');
            if (card && e.relatedTarget && !card.contains(e.relatedTarget)) {
                hideTooltip();
            }
        });

        document.addEventListener('click', (e) => {
            if (e.target.closest('#audit-global-popover-close')) {
                e.stopPropagation();
                hideTooltip();
                return;
            }
            if (isTouchOrMobile()) {
                const card = e.target.closest('[data-audit-explicacao], [data-audit-html-b64]');
                const inPopover = Boolean(e.target.closest('#audit-global-popover'));
                if (card) {
                    const interactive = e.target.closest('button, a, input, select, textarea');
                    if (interactive && interactive !== card && !interactive.hasAttribute('data-audit-explicacao') && !interactive.hasAttribute('data-audit-html-b64')) {
                        return;
                    }
                    e.stopPropagation();
                    if (activeTarget === card) {
                        hideTooltip();
                    } else {
                        showTooltip(card, true);
                    }
                } else if (!inPopover && activeTarget) {
                    hideTooltip();
                }
            }
        }, true);

        window.addEventListener('scroll', (e) => {
            if (e && e.target && e.target.closest && e.target.closest('#audit-global-popover')) return;
            hideTooltip();
        }, true);
    }

    /**
     * Exibe o modal de detalhes completos da Ordem de Serviço selecionada
     */
    async abrirDetalhesOSModal(id) {
        if (!id) return;
        const cleanId = String(id || '').replace(/^#/, '').trim();
        const upperClean = cleanId.toUpperCase();

        const searchSources = [
            this.chamadosList,
            this.concludedList,
            this.viariaConcludedList,
            this.pracaServicesList,
            this.emergenciaServicesList,
            this.completedPagination && this.completedPagination.items,
            window.chamadosListCache
        ];
        let item = null;
        for (const src of searchSources) {
            if (!Array.isArray(src)) continue;
            const found = src.find(c => {
                if (!c) return false;
                const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
                const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
                return p === upperClean || cid === upperClean;
            });
            if (found) { item = found; break; }
        }

        // Como a listagem do grid não traz colunas pesadas (pontos_final, evidencias base64, materiais, etc.)
        // para economizar Egress, sempre enriquecemos a OS com fetchById sob demanda se ela não tiver sido enriquecida ainda:
        if (window.supabaseClient && window.ChamadosRepository) {
            try {
                const repo = new window.ChamadosRepository();
                const hasFechamentosCarregados = Array.isArray(item?.fechamentosRaw) && item.fechamentosRaw.length > 0;
                const isConcluidaOuComReparo = item && (item.isConcluida || item.status === 'Concluída' || item.status === 'Concluida' || item.dataFechamento || item.materialUtilizado);
                const needsEnrich = !item || !item._isEnriched || !item.rawPontosFinal || (Array.isArray(item.rawPontosFinal) && item.rawPontosFinal.length === 0) || (isConcluidaOuComReparo && !hasFechamentosCarregados);
                if (needsEnrich) {
                    const fullRow = await repo.fetchById(cleanId);
                    if (fullRow) {
                        const prevReincidente = item?._isReincidencia30d;
                        const prevReincidenteInfo = item?._reincidencia30dInfo;
                        const prevAudit = item?.audit;

                        const ModelClass = window.ChamadoModel;
                        const fullItem = (fullRow instanceof ModelClass) ? fullRow : (ModelClass && typeof ModelClass.fromRow === 'function' ? ModelClass.fromRow(fullRow) : (ModelClass ? new ModelClass(fullRow) : fullRow));
                        fullItem._isEnriched = true;
                        if (prevAudit && !fullItem.audit) fullItem.audit = prevAudit;

                        // Preserva ou recalcula a auditoria de reincidência por garantia (OS Viária)
                        if (prevReincidente !== undefined) {
                            fullItem._isReincidencia30d = prevReincidente;
                            fullItem._reincidencia30dInfo = prevReincidenteInfo;
                        }
                        if (!fullItem.isDireto && !fullItem.isPraca && typeof this.processarReincidenciasGarantia === 'function') {
                            const sourceList = (this.concludedList && this.concludedList.length > 0)
                                ? this.concludedList
                                : ((this.chamadosList && this.chamadosList.length > 0) ? this.chamadosList : (window.chamadosListCache || []));
                            await this.processarReincidenciasGarantia([fullItem, ...sourceList], { usarHistoricoEmCache: true });
                        }

                        item = fullItem;

                        // Atualiza as referências nas listas em memória mantendo os getters do protótipo
                        if (this.chamadosList && Array.isArray(this.chamadosList)) {
                            const idx = this.chamadosList.findIndex(c => {
                                const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
                                const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
                                return p === upperClean || cid === upperClean;
                            });
                            if (idx >= 0) this.chamadosList[idx] = fullItem;
                            else this.chamadosList.push(fullItem);
                        }
                        if (window.chamadosListCache && Array.isArray(window.chamadosListCache)) {
                            const idx = window.chamadosListCache.findIndex(c => {
                                const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
                                const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
                                return p === upperClean || cid === upperClean;
                            });
                            if (idx >= 0) window.chamadosListCache[idx] = fullItem;
                            else window.chamadosListCache.push(fullItem);
                        }
                    }
                }
            } catch (errRemoto) {
                console.warn('⚠️ [OSController] Erro ao buscar detalhes da OS sob demanda via fetchById:', errRemoto);
            }
        }

        if (item && !item.isDireto && !item.isPraca && item._isReincidencia30d === undefined && typeof this.processarReincidenciasGarantia === 'function') {
            const sourceList = (this.concludedList && this.concludedList.length > 0)
                ? this.concludedList
                : ((this.chamadosList && this.chamadosList.length > 0) ? this.chamadosList : (window.chamadosListCache || []));
            await this.processarReincidenciasGarantia([item, ...sourceList], { usarHistoricoEmCache: true });
        }
        
        if (!item && !window.supabaseClient && window.ChamadoModel) {
            item = new window.ChamadoModel({
                id: cleanId,
                protocolo: cleanId,
                status: 'Concluída',
                data_abertura: '2023-08-09T10:00:00Z',
                data_conclusao: '2023-08-09T14:30:00Z',
                municipe_nome: 'Munícipe (Demonstração)',
                operador: 'Sistema',
                prioridade: 'Normal',
                problema_inicial: 'Lâmpada queimada',
                problema_encontrado: 'Lâmpada queimada',
                plaqueta_inicial: 'P-10492',
                plaqueta_final: 'P-10492',
                coordenada_inicial: '-21.980500, -46.791200',
                coordenada_reparo: '-21.980850, -46.791520',
                endereco: 'Av. Principal, 500',
                materiais: '',
                status_auditoria: 'Concluída'
            });
        }
        if (!item) {
            if (window.Toast) {
                window.Toast.show(`Ordem de Serviço #${cleanId} não encontrada.`, 'warning');
            } else {
                window.showAlertModal(`Ordem de Serviço #${cleanId} não encontrada.`);
            }
            return;
        }

        this.currentModalItem = item;

        const modal = document.getElementById('modalDetalhesOSAuditoria');
        const isModalAlreadyOpen = modal && !modal.classList.contains('hidden');

        if (!this.modalHistory) this.modalHistory = [];

        if (!isModalAlreadyOpen) {
            this.modalHistory = [];
        } else if (this.currentModalProtocolo && this.currentModalProtocolo !== item.protocolo && !this._isNavigatingHistory) {
            this.modalHistory.push(this.currentModalProtocolo);
        }
        this.currentModalProtocolo = item.protocolo;

        const elProt = document.getElementById('detalheModalProtocolo');
        if (elProt) elProt.innerText = `Protocolo #${item.protocolo}`;
        
        const elSub = document.getElementById('detalheModalDataSub');
        if (elSub) {
            const dAbModal = this._getDataAberturaValida(item);
            const dLibModal = this._getDataLiberacaoValida(item);
            const dataAb = dAbModal ? dAbModal.toLocaleDateString('pt-BR') : '--/--/----';
            const dataLib = dLibModal ? dLibModal.toLocaleDateString('pt-BR') : 'Aguardando';
            const dataConc = item.dataConclusao ? item.dataConclusao.toLocaleDateString('pt-BR') : 'Em aberto';
            const sla = item.calcularSLA ? item.calcularSLA() : null;
            const slaText = sla ? ` | SLA: ${sla.label}` : '';
            const prorrogText = item.diasProrrogados > 0 ? ` (+${item.diasProrrogados}d prorrogado)` : '';
            const datasText = (!dLibModal || item.hasHorarioAberturaLiberacaoDistinto)
                ? `Abertura: ${dataAb} | Liberada: ${dataLib}`
                : `Abertura/Liberação: ${dataAb}`;
            elSub.innerText = `${datasText} | Conclusão: ${dataConc}${slaText}${prorrogText}`;
        }

        const elStatusBadge = document.getElementById('detalheModalStatusBadge');
        if (elStatusBadge) {
            elStatusBadge.innerText = item.statusBadgeLabel;
            const stNorm = item.normalizedStatus;
            if (stNorm === 'concluida') {
                elStatusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-success-container text-on-success-container';
            } else if (stNorm === 'cancelada') {
                elStatusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-surface-container-high text-on-surface-variant';
            } else if (stNorm === 'rejeitada') {
                elStatusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800 border border-rose-300';
            } else if (stNorm === 'bloqueada') {
                elStatusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300';
            } else {
                elStatusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-error-container text-on-error-container';
            }
        }

        const elAuditBadge = document.getElementById('detalheModalAuditBadge');
        if (elAuditBadge) {
            const stNormBadge = item.normalizedStatus;
            const showAuditPill = Boolean(stNormBadge === 'concluida' || stNormBadge === 'rejeitada' || item.isAuditoriaConcluida);
            if (showAuditPill) {
                const isAudConc = Boolean(item.isAuditoriaConcluida || String(item.statusAuditoria || '').toLowerCase().includes('conclu'));
                elAuditBadge.innerText = isAudConc ? 'Auditoria Concluída' : 'Auditoria Pendente';
                elAuditBadge.className = isAudConc
                    ? 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-300';
            } else {
                elAuditBadge.classList.add('hidden');
            }
        }

        const container = document.getElementById('detalheModalConteudo');
        if (container) {
            container.innerHTML = this.buildDetalhesOSModalHtml(item);
            this.carregarLogsNoModal(item.protocolo);
        }
        this.setupGlobalAuditTooltip();

        const box = document.getElementById('modalDetalhesOSBox');
        if (modal && box) {
            modal.classList.remove('hidden');
            setTimeout(() => {
                box.classList.remove('scale-95', 'opacity-0');
                box.classList.add('scale-100', 'opacity-100');
            }, 10);
        }
    }

    /**
     * Retorna à OS anterior quando navegando por links de OSs duplicadas/vinculadas no modal
     */
    async voltarModalOS() {
        if (!this.modalHistory || this.modalHistory.length === 0) return;
        const prevProtocol = this.modalHistory.pop();
        this._isNavigatingHistory = true;
        try {
            await this.abrirDetalhesOSModal(prevProtocol);
        } finally {
            this._isNavigatingHistory = false;
        }
    }

    /**
     * Carrega e renderiza o histórico de auditoria (logs_protocolos) no modal de detalhes da OS
     */
    async carregarLogsNoModal(protocolo) {
        const listEl = document.getElementById('detalheModalLogsList');
        const containerSecao = document.getElementById('containerHistoricoLogsModal');
        if (!listEl) return;

        if (!window.LogsRepository) {
            if (containerSecao) containerSecao.classList.remove('hidden');
            listEl.innerHTML = '<div class="py-2 text-on-surface-variant text-[11px] italic">Módulo de histórico indisponível no momento.</div>';
            return;
        }

        try {
            if (containerSecao) containerSecao.classList.remove('hidden');
            const protStr = String(protocolo || '').trim();
            const [logsRes, prorrogRes] = await Promise.allSettled([
                window.LogsRepository.buscarLogsPorProtocolo(protocolo),
                (window.supabaseClient && protStr)
                    ? window.supabaseClient
                        .from('solicitacoes_prorrogacao')
                        .select('*')
                        .neq('tipo', 'reavaliacao')
                        .contains('protocolos', [protStr])
                        .order('criado_em', { ascending: false })
                    : Promise.resolve({ data: [] })
            ]);
            const logs = logsRes.status === 'fulfilled' ? (logsRes.value || []) : [];
            const prorrogacoes = (prorrogRes.status === 'fulfilled' && prorrogRes.value && Array.isArray(prorrogRes.value.data))
                ? prorrogRes.value.data
                : [];

            const prorrogacoesHtml = prorrogacoes.map(pr => {
                const st = String(pr.status || 'pendente').toLowerCase();
                const stBadge = st === 'aprovada'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : (st === 'rejeitada' ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-amber-100 text-amber-800 border-amber-300');
                const stLabel = st === 'aprovada' ? 'PRORROGAÇÃO APROVADA' : (st === 'rejeitada' ? 'PRORROGAÇÃO REJEITADA' : 'PRORROGAÇÃO PENDENTE');
                const tipoLabel = pr.tipo === 'justificativa_atraso' ? 'Justificativa de Atraso' : 'Prorrogação de Prazo';
                const escopoBadge = pr.escopo === 'lote'
                    ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">Lote (${(pr.protocolos || []).length} OS)</span>`
                    : '';
                const dataCriado = pr.criado_em ? new Date(pr.criado_em).toLocaleString('pt-BR') : 'Data n/d';
                const dataDecidido = pr.decidido_em ? new Date(pr.decidido_em).toLocaleString('pt-BR') : '';
                const fotos = Array.isArray(pr.fotos) ? pr.fotos : [];
                const fotosHtml = fotos.length > 0 ? `
                    <div class="flex items-center gap-1.5 flex-wrap pt-1">
                        ${fotos.map((url, idx) => `
                            <button type="button" onclick="window.prorrogacoesController?.verProvas ? window.prorrogacoesController.verProvasHistorico('${pr.id}') : window.open('${url}', '_blank')" title="Abrir prova ${idx + 1}" class="block w-14 h-14 rounded-lg overflow-hidden border border-outline-variant/60 hover:opacity-90 cursor-pointer">
                                <img src="${url}" alt="Prova ${idx + 1}" class="w-full h-full object-cover" />
                            </button>
                        `).join('')}
                    </div>
                ` : '';

                const nomeSolic = (pr.solicitante_nome && pr.solicitante_nome !== 'Usuário') ? pr.solicitante_nome : (pr.solicitante_email || pr.solicitante_nome || 'Manutentor');
                const nomeAprov = (pr.aprovador_nome && pr.aprovador_nome !== 'Usuário') ? pr.aprovador_nome : (pr.aprovador_email || pr.aprovador_nome || '');
                return `
                    <div class="p-2.5 rounded-lg bg-surface-container-lowest border border-indigo-200/80 space-y-1.5 shadow-2xs text-[11px] min-w-0">
                        <div class="flex items-center justify-between gap-2 border-b border-outline-variant/20 pb-1 flex-wrap">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="px-2 py-0.5 rounded text-[10px] font-bold border ${stBadge}">${stLabel}</span>
                                ${escopoBadge}
                                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-secondary/10 text-secondary">+${pr.dias_solicitados || 0}d solicitados</span>
                            </div>
                            <span class="font-mono text-on-surface-variant text-[10px] flex items-center gap-1">
                                <span class="material-symbols-outlined text-[12px]">schedule</span>
                                ${dataCriado}
                            </span>
                        </div>
                        <div class="text-on-surface font-semibold min-w-0 break-words">${tipoLabel} — ${pr.motivo || 'Motivo não informado'}</div>
                        ${pr.justificativa ? `<div class="text-on-surface-variant bg-surface-container-low/70 p-2 rounded border border-outline-variant/30 leading-relaxed min-w-0 break-words">${pr.justificativa}</div>` : ''}
                        ${pr.observacao_gestor ? `<div class="text-[10.5px] p-2 rounded bg-surface-container-low border border-outline-variant/70 text-on-surface-variant min-w-0 break-words"><b>Decisão do Gestor:</b> ${pr.observacao_gestor}</div>` : ''}
                        ${fotosHtml}
                        <div class="flex items-center justify-between flex-wrap gap-1.5 text-[10px] text-on-surface-variant/80 pt-1 border-t border-outline-variant/40">
                            <span class="min-w-0 break-words">👤 <b>Solicitante:</b> ${nomeSolic}</span>
                            ${nomeAprov ? `<span class="min-w-0 break-words">✅ <b>Gestor:</b> ${nomeAprov}${dataDecidido ? ` (${dataDecidido})` : ''}</span>` : ''}
                        </div>
                    </div>
                `;
            }).join('');

            if ((!logs || logs.length === 0) && !prorrogacoesHtml) {
                listEl.innerHTML = `
                    <div class="py-3 px-3 bg-surface-container-lowest rounded-lg border border-outline-variant/30 text-center text-on-surface-variant text-[11px] italic">
                        Nenhuma alteração ou observação registrada ainda neste protocolo.
                    </div>
                `;
                return;
            }

            listEl.innerHTML = prorrogacoesHtml + logs.map(log => {
                if (window.LogsRepository && typeof window.LogsRepository.renderLogCard === 'function') {
                    return window.LogsRepository.renderLogCard(log);
                }
                return '';
            }).join('');
        } catch (err) {
            console.warn('⚠️ Erro ao carregar logs no modal:', err);
            listEl.innerHTML = `<span class="text-error italic text-[11px]">Erro ao buscar histórico: ${err.message}</span>`;
        }
    }

    /**
     * Constrói o HTML dinâmico das informações detalhadas da OS para o modal no Painel
     */
    buildDetalhesOSModalHtml(item) {
        if (item && typeof window !== 'undefined') {
            window._ultimoItemDetalhesOS = item;
        }
        const isPracaOS = Boolean(
            item.isPraca ||
            (item.protocolo && String(item.protocolo).trim().toUpperCase().startsWith('P'))
        );
        const coordIni = window.ChamadoModel.formatCoordPair(item.coordenadaInicial);
        const coordFin = window.ChamadoModel.formatCoordPair(item.coordenadaReparo);
        const linkMaps = (coordFin.lat !== '--') ? `https://www.google.com/maps/search/?api=1&query=${coordFin.lat},${coordFin.lng}` : (coordIni.lat !== '--' ? `https://www.google.com/maps/search/?api=1&query=${coordIni.lat},${coordIni.lng}` : '#');

        const ptsList = (item.addressPoints || [item.endereco || 'Endereço não informado']).map(p => `<li class="truncate">• ${p}</li>`).join('');

        let cIniStr = item.coordenadaInicial || item.coordenada_inicial || item.coordenada || '';
        let cRepStr = item.coordenadaReparo || item.coordenada_reparo || '';
        
        if (!cIniStr && item.rawPontos && item.rawPontos.length > 0) {
            cIniStr = item.rawPontos[0].coordenada || item.rawPontos[0].coordenada_inicial || '';
        }
        if (!cRepStr && item.rawPontos && item.rawPontos.length > 0) {
            cRepStr = item.rawPontos[0].coordenada_reparo || item.rawPontos[0].coordenada || '';
        }

        let distM = null;
        if (item.distanciaCalculadaMetros !== undefined && item.distanciaCalculadaMetros !== null) {
            distM = item.distanciaCalculadaMetros;
        } else if (cIniStr && cRepStr && window.ChamadoModel) {
            distM = window.ChamadoModel.calcularDistanciaMetros(cIniStr, cRepStr);
        }

        if ((distM === null || isNaN(distM)) && item.audit && item.audit.distancia !== undefined && item.audit.distancia !== null) {
            distM = Number(item.audit.distancia);
        }

        let distFormatted = 'Não informada (Sem coordenadas)';
        if (distM !== null && !isNaN(distM)) {
            if (distM < 1000) {
                distFormatted = `${Math.round(distM)} metros`;
            } else {
                distFormatted = `${(distM / 1000).toFixed(2)} km (${Math.round(distM)} m)`;
            }
        } else if (item.isDistanciaAcima100m) {
            distFormatted = '> 100 metros (Divergente)';
        }

        let isAdminUser = false;
        let isManutentorUser = false;
        try {
            if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
                const r = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
                if (r === 'admin') isAdminUser = true;
                if (r === 'manutentor') isManutentorUser = true;
            }
            if (window.usuarioLogadoSupabase) {
                const r = String(window.usuarioLogadoSupabase.role || window.usuarioLogadoSupabase.cargo || '').toLowerCase();
                if (r.includes('manutencao') || r.includes('manutentor') || r.includes('tecnico')) {
                    isManutentorUser = true;
                } else if (!isAdminUser && (r.includes('admin') || r.includes('gestor') || r.includes('supervisor'))) {
                    isAdminUser = true;
                }
            }
            const localRole = String(localStorage.getItem('user_role') || '').toLowerCase();
            if (localRole.includes('manutentor')) {
                isManutentorUser = true;
            } else if (!isAdminUser && localRole.includes('admin')) {
                isAdminUser = true;
            }
            if (!isManutentorUser && (window.isManutentorView || (document.body && document.body.classList.contains('manutentor-view')) || window.location.href.toLowerCase().includes('manutentor'))) {
                isManutentorUser = true;
            }
            // Se for explicitamente identificado como manutentor, nunca deve ser considerado admin
            if (isManutentorUser) {
                isAdminUser = false;
            }
        } catch(e) {}

        if (isManutentorUser && window.prorrogacoesController && !window.reavaliacoesPendentesMap && !window._carregandoReavStatus) {
            window._carregandoReavStatus = true;
            window.prorrogacoesController.carregarStatusManutentor()
                .then(() => {
                    window._carregandoReavStatus = false;
                    if (window.reavaliacoesPendentesMap && Object.keys(window.reavaliacoesPendentesMap).length > 0 && item?.protocolo) {
                        const modalEl = document.getElementById('os-details-modal');
                        if (modalEl && !modalEl.classList.contains('hidden') && typeof this.abrirDetalhesOSModal === 'function') {
                            this.abrirDetalhesOSModal(item.protocolo);
                        }
                    }
                })
                .catch(() => { window._carregandoReavStatus = false; });
        }

        const isJaUrgente = (String(item.prioridade || '').trim().toLowerCase() === 'urgente');
        const isJaCancelada = (item.normalizedStatus === 'cancelada');
        const isJaRejeitada = (item.normalizedStatus === 'rejeitada');
        const isConcluida = (item.normalizedStatus === 'concluida');
        const isPendente = (item.normalizedStatus === 'pendente');
        const isBloqueada = (item.normalizedStatus === 'bloqueada');
        const isAuditoriaConcluida = Boolean(item.isAuditoriaConcluida || String(item.statusAuditoria || '').toLowerCase().includes('conclu'));
        const hasFechamentoOuSessao = Boolean(
            (item.fechamentosList && item.fechamentosList.length > 0) ||
            (item.sessoesList && item.sessoesList.length > 0) ||
            (item.rawRow && Array.isArray(item.rawRow.fechamentos_os) && item.rawRow.fechamentos_os.length > 0)
        );
        const showAuditoriaBlock = Boolean((isConcluida || isJaRejeitada || isAuditoriaConcluida) && !isPracaOS);
        const showGlosasBlock = Boolean(isConcluida || isJaRejeitada || (Array.isArray(item.glosas) && item.glosas.length > 0));

        const rulesList = (window.ChamadoModel && window.ChamadoModel.AUDIT_RULES) ? window.ChamadoModel.AUDIT_RULES : [];
        const auditBadgesHtml = rulesList.filter(r => {
            if (isManutentorUser) {
                if (r.key === 'postePlaquetaDivergente' || r.key === 'reincidencia30d' || r.key === 'sessaoAcima6h' || r.key === 'outraPlaquetaProxima' || r.key === 'precisaAnexarFoto' || r.key === 'anexoFaltante') {
                    return false;
                }
            }
            if (!item.isPraca && r.key === 'sessaoAcima6h') return false;
            const viariaOnlyKeys = ['problemaDivergente', 'plaquetaDivergente', 'quantidadeDivergente', 'outraPlaquetaProxima', 'plaquetaProblematica', 'precisaAnexarFoto'];
            if (item.isPraca && viariaOnlyKeys.includes(r.key)) return false;
            return true;
        }).map(r => {
            const isActive = !!item[r.modelProperty];
            let tooltipAttr = `data-audit-explicacao="${r.explicacao}"`;
            if (r.key === 'reincidencia30d' && isActive && Array.isArray(item.reincidencia30dInfo) && item.reincidencia30dInfo.length > 0) {
                const escReinc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
                const fmtGarantia = (dias) => (window.MateriaisService && typeof window.MateriaisService.formatarGarantia === 'function')
                    ? window.MateriaisService.formatarGarantia(dias)
                    : `${dias}d`;
                const itemsHtml = item.reincidencia30dInfo.map(rc => `
                    <div style="padding:6px 8px;border-radius:6px;background:rgba(30,41,59,0.9);border:1px solid rgba(51,65,85,0.8);margin-bottom:4px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:2px;">
                            <span style="font-size:10px;text-transform:uppercase;font-weight:700;color:#fb7185;">Plaqueta: ${escReinc(rc.plaqueta)}</span>
                            <span style="padding:1px 6px;border-radius:4px;font-size:9.5px;font-weight:700;background:rgba(244,63,94,0.2);color:#fda4af;border:1px solid rgba(244,63,94,0.3);">${rc.diasAtras}d / Gar. ${escReinc(fmtGarantia(rc.garantiaDias))}</span>
                        </div>
                        <div style="color:#fde68a;font-size:10.5px;font-weight:600;margin-bottom:2px;">${escReinc(rc.material || 'Componente')}</div>
                        <div style="color:#cbd5e1;font-size:10.5px;">OS Anterior: <strong>${escReinc(rc.protocoloAnterior)}</strong> (${escReinc(rc.dataAnterior || 'Data não informada')})</div>
                    </div>
                `).join('');
                try {
                    const b64 = btoa(unescape(encodeURIComponent(itemsHtml)));
                    tooltipAttr = `data-audit-html-b64="${b64}" data-audit-title="Reincidência dentro da Garantia:"`;
                } catch (eB64) {}
            }
            return `
            <div class="p-2 sm:p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-help min-w-0 ${isActive ? 'bg-rose-50 border-rose-200 text-rose-900 shadow-sm' : 'bg-surface-container-low border-outline-variant/40 text-on-surface-variant hover:bg-surface-container'}" ${tooltipAttr}>
                <span class="text-[11px] font-bold leading-tight min-w-0 break-words pointer-events-none ${isActive ? 'text-rose-900' : 'text-on-surface'}">${r.label}</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-extrabold flex-shrink-0 pointer-events-none ${isActive ? 'bg-rose-600 text-white' : 'bg-surface-container-high text-on-surface-variant'}">${isActive ? 'SIM' : 'NÃO'}</span>
            </div>
            `;
        }).join('');

        const getCleanOp = (v) => {
            if (!v) return '';
            const s = String(v).trim();
            if (s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined' || s.toLowerCase() === 'não informado' || s.toLowerCase() === 'nao informado') return '';
            return s;
        };

        const opAbertura = getCleanOp(item.displayOperadorAbertura) ||
                           getCleanOp(item.operadorAbertura) ||
                           getCleanOp(item.operador) ||
                           getCleanOp(item.userEmail) ||
                           getCleanOp(item.user_email) ||
                           getCleanOp(item.rawRow?.user_email) ||
                           getCleanOp(item.rawRow?.operador) ||
                           getCleanOp(item.municipeNome) ||
                           'Não informado';
        const opFinalizacao = getCleanOp(item.displayOperadorFinalizacao) || getCleanOp(item.operadorFinalizacao) || 'Pendente finalização';

        const historyBannerHtml = (this.modalHistory && this.modalHistory.length > 0) ? `
            <div class="p-2.5 bg-secondary-fixed/80 border border-secondary/30 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-on-secondary-fixed shadow-2xs mb-3">
                <div class="flex items-center gap-2 min-w-0 flex-1">
                    <span class="material-symbols-outlined text-[18px] text-secondary shrink-0">link</span>
                    <span class="min-w-0 break-words">Visualizando OS referenciada como duplicata <strong class="font-mono font-bold text-on-secondary-fixed-variant">#${item.protocolo}</strong></span>
                </div>
                <button type="button" onclick="window.osController.voltarModalOS()" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-bold bg-surface-container-lowest text-secondary hover:bg-secondary-fixed hover:text-on-secondary-fixed border border-secondary/40 hover:border-secondary/60 active:scale-95 transition-all shadow-2xs cursor-pointer shrink-0">
                    <span class="material-symbols-outlined text-[16px]">arrow_back</span>
                    <span>Voltar para #${this.modalHistory[this.modalHistory.length - 1]}</span>
                </button>
            </div>
        ` : '';

        return `
        ${historyBannerHtml}
        <!-- Seção 1: Solicitante & Ações Administrativas no Topo -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl space-y-1 min-w-0 break-words">
                <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 mb-1.5 flex items-center gap-1">
                    <span class="material-symbols-outlined text-[16px]">person</span>
                    <span>Solicitante & Atendimento</span>
                </div>
                <div><b class="text-on-surface-variant font-medium">Munícipe:</b> <span class="font-medium text-on-surface">${item.municipeNome || 'Não informado'}</span></div>
                ${(item.telefoneCelular || item.telefoneFixo || item.rawRow?.telefone_celular || item.rawRow?.telefone_fixo) ? `<div><b class="text-on-surface-variant font-medium">Telefone/Contato:</b> <span class="font-medium text-on-surface">${[item.telefoneCelular || item.rawRow?.telefone_celular, item.telefoneFixo || item.rawRow?.telefone_fixo].filter(Boolean).join(' / ')}</span></div>` : ''}
                <div><b class="text-on-surface-variant font-medium">CPF Solicitante:</b> <span class="font-medium text-on-surface">${item.maskedCpfSolicitante || 'Não informado'}</span></div>
                <div><b class="text-on-surface-variant font-medium">Cadastrado por (Abertura):</b> <span class="font-semibold text-secondary">${opAbertura}</span></div>
                <div><b class="text-on-surface-variant font-medium">Finalizado por (Conclusão):</b> <span class="font-semibold ${item.normalizedStatus === 'concluida' ? 'text-emerald-700' : 'text-on-surface-variant'}">${opFinalizacao}</span></div>
                <div><b class="text-on-surface-variant font-medium">Prioridade:</b> <span class="font-medium text-on-surface">${item.prioridade || 'Normal'}</span></div>
                ${(() => {
                    const dAbInfo = this._getDataAberturaValida(item);
                    const dLibInfo = this._getDataLiberacaoValida(item);
                    const abStr = dAbInfo ? dAbInfo.toLocaleString('pt-BR') : '--/--/----';
                    const libStr = dLibInfo ? dLibInfo.toLocaleString('pt-BR') : 'Aguardando liberação';
                    let triagemHtml = '';
                    if (dAbInfo && dLibInfo && item.hasHorarioAberturaLiberacaoDistinto && dLibInfo.getTime() > dAbInfo.getTime()) {
                        const diffMin = Math.round((dLibInfo.getTime() - dAbInfo.getTime()) / 60000);
                        const dias = Math.floor(diffMin / 1440);
                        const horas = Math.floor((diffMin % 1440) / 60);
                        const mins = diffMin % 60;
                        const triagemTxt = dias > 0 ? `${dias}d ${horas}h` : (horas > 0 ? `${horas}h ${mins}min` : `${mins}min`);
                        triagemHtml = ` <span class="inline-flex items-center px-1.5 py-0.5 rounded bg-surface-container-high/80 text-on-surface-variant text-[10px] font-semibold">Triagem: ${triagemTxt}</span>`;
                    }
                    return `
                        <div class="pt-1 mt-1 border-t border-outline-variant/25 space-y-0.5">
                            <div><b class="text-on-surface-variant font-medium">Abertura do chamado:</b> <span class="font-medium text-on-surface">${abStr}</span></div>
                            <div><b class="text-on-surface-variant font-medium">Liberada p/ empresa:</b> <span class="font-semibold ${dLibInfo ? 'text-emerald-700' : 'text-amber-700'}">${libStr}</span>${triagemHtml}</div>
                        </div>
                    `;
                })()}
                ${((isPendente || isBloqueada) && item.motivoAprovacao) ? `
                <div class="mt-2 pt-2 border-t border-outline-variant/30 text-xs">
                    ${this.renderMotivoAprovacaoDetalhesHtml(item)}
                </div>` : ''}
            </div>

            <!-- Bloco 2: Ações Administrativas -->
            <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl space-y-2 flex flex-col justify-between min-w-0">
                <div>
                    <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex flex-wrap items-center justify-between gap-1.5">
                        <span class="flex items-center gap-1.5">
                            <span class="material-symbols-outlined text-[18px]">admin_panel_settings</span>
                            <span>Ações Administrativas</span>
                        </span>
                        ${isAdminUser ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">Painel Admin</span>` : ''}
                    </div>
                    ${item.travadaPagamento ? `
                    <div class="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2 min-w-0">
                        <span class="material-symbols-outlined text-[18px] text-rose-700 shrink-0">lock</span>
                        <span class="min-w-0 break-words"><strong>OS Paga e Travada Permanentemente</strong>${item.medicaoPeriodoTravado ? ` (Medição ${item.medicaoPeriodoTravado})` : ''}. Materiais, glosas, fechamentos e status não podem mais ser alterados.</span>
                    </div>` : ''}
                    
                    <div class="flex flex-wrap items-center gap-2 pt-2">
                        ${isManutentorUser ? `
                            ${!isJaRejeitada && !isConcluida && !isJaCancelada ? `
                            <button type="button" onclick="window.rejeitarOSManutentor('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                <span class="material-symbols-outlined text-[16px]">thumb_down</span>
                                <span>Rejeitar OS</span>
                            </button>` : (isJaRejeitada ? `
                            <button type="button" disabled class="inline-flex items-center gap-1 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-300 opacity-70 cursor-not-allowed">
                                <span class="material-symbols-outlined text-[15px]">thumb_down</span>
                                <span>OS Rejeitada</span>
                            </button>` : '')}
                        ` : ''}

                        ${(isAdminUser && !isConcluida && !isJaCancelada && !isJaRejeitada && !item.travadaPagamento) ? `
                            <button type="button" onclick="window.abrirEdicaoOS ? window.abrirEdicaoOS('${item.protocolo || item.id}', event) : (window.osController && window.osController.abrirEdicaoOS('${item.protocolo || item.id}', event))" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-secondary text-white hover:bg-secondary-container hover:text-on-secondary-container active:scale-95 transition-all shadow-2xs cursor-pointer" title="Editar dados desta Ordem de Serviço">
                                <span class="material-symbols-outlined text-[16px]">edit</span>
                                <span>Editar OS</span>
                            </button>
                        ` : ''}

                        ${((isAdminUser || isManutentorUser) && (hasFechamentoOuSessao || isConcluida || isJaRejeitada) && !item.travadaPagamento) ? `
                            <button type="button" onclick="window.editarMateriaisAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-secondary text-on-secondary hover:bg-secondary-container active:scale-95 transition-all shadow-2xs cursor-pointer" title="Editar lista de materiais desta OS">
                                <span class="material-symbols-outlined text-[16px]">edit_note</span>
                                <span>Editar Materiais</span>
                            </button>
                        ` : ''}

                        ${(isManutentorUser && !isConcluida && !isJaCancelada && !isJaRejeitada && !item.travadaPagamento) ? `
                            <button type="button" onclick="window.prorrogacoesController?.abrirModalSolicitacaoIndividual('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Solicitar prorrogação de prazo ou justificar atraso">
                                <span class="material-symbols-outlined text-[16px]">more_time</span>
                                <span>Solicitar Prorrogação</span>
                            </button>
                        ` : ''}

                        <button type="button" onclick="(window.abrirModalAdicionarObservacao ? window.abrirModalAdicionarObservacao('${item.protocolo || item.id}') : window.osController.abrirModalAdicionarObservacao('${item.protocolo || item.id}'))" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-amber-500 text-white hover:bg-amber-600 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Adicionar uma nova observação/apontamento nesta OS">
                            <span class="material-symbols-outlined text-[16px]">add_comment</span>
                            <span>+ Nova Observação</span>
                        </button>

                        ${((isAdminUser || isManutentorUser) && isConcluida && !item.travadaPagamento) ? `
                            <button type="button" onclick="window.osController?.corrigirPlaquetaOS('${item.protocolo || item.id}', event)" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Corrigir Plaqueta / Coordenada / Poste da OS">
                                <span class="material-symbols-outlined text-[16px]">edit_location_alt</span>
                                <span>Corrigir Plaqueta</span>
                            </button>
                        ` : ''}

                        ${isAdminUser ? `
                            ${((isConcluida || isJaRejeitada) && !item.travadaPagamento) ? (
                                isAuditoriaConcluida ? `
                                <button type="button" onclick="window.desfazerAuditoriaModal('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Desfazer conclusão e reabrir auditoria">
                                    <span class="material-symbols-outlined text-[16px]">undo</span>
                                    <span>Desfazer Auditoria</span>
                                </button>` : `
                                <button type="button" onclick="window.confirmarAuditoriaModal('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Confirmar conclusão da auditoria desta OS">
                                    <span class="material-symbols-outlined text-[16px]">verified</span>
                                    <span>Confirmar Auditoria</span>
                                </button>`
                            ) : ''}

                            ${isPendente ? `
                            <button type="button" onclick="window.aprovarOSAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                <span class="material-symbols-outlined text-[16px]">check</span>
                                <span>Aprovar OS</span>
                            </button>` : ''}

                            ${isBloqueada ? `
                            <button type="button" onclick="window.liberarOSBloqueadaAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Liberar OS para a empresa">
                                <span class="material-symbols-outlined text-[16px]">lock_open</span>
                                <span>Liberar OS</span>
                            </button>` : ''}

                            ${(!isConcluida && !isJaCancelada && !isJaRejeitada && !isBloqueada && !isPendente) ? `
                            <button type="button" onclick="window.bloquearOSAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Bloquear OS temporariamente">
                                <span class="material-symbols-outlined text-[16px]">lock</span>
                                <span>Bloquear OS</span>
                            </button>` : ''}

                            ${(!isConcluida && !isJaCancelada && !isJaRejeitada && !isBloqueada) ? (
                                !isJaUrgente ? `
                                <button type="button" onclick="window.alterarPrioridadeOS('${item.protocolo || item.id}', 'Urgente')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-amber-500 text-white hover:bg-amber-600 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">priority_high</span>
                                    <span>Priorizar para Urgente</span>
                                </button>` : `
                                <button type="button" onclick="window.alterarPrioridadeOS('${item.protocolo || item.id}', 'Normal')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">restart_alt</span>
                                    <span>Retornar para Normal</span>
                                </button>`
                            ) : ''}

                            ${((isConcluida || isJaCancelada || isJaRejeitada) && !item.travadaPagamento) ? `
                            <button type="button" onclick="window.reabrirOSAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-secondary text-on-secondary hover:bg-secondary-container active:scale-95 transition-all shadow-2xs cursor-pointer">
                                <span class="material-symbols-outlined text-[16px]">undo</span>
                                <span>${isJaCancelada ? 'Reabrir OS Cancelada' : (isConcluida ? 'Reabrir OS Concluída' : 'Reabrir OS Rejeitada')}</span>
                            </button>` : ''}

                            ${!isConcluida ? (
                                !isJaCancelada ? `
                                <button type="button" onclick="window.cancelarOSAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">block</span>
                                    <span>Cancelar OS</span>
                                </button>` : `
                                <button type="button" disabled class="inline-flex items-center gap-1 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-semibold bg-surface-container-low text-on-surface-variant border border-outline-variant opacity-70 cursor-not-allowed">
                                    <span class="material-symbols-outlined text-[15px]">block</span>
                                    <span>OS Cancelada</span>
                                </button>`
                            ) : ''}
                        ` : ''}

                        ${(!isAdminUser && !isManutentorUser) ? `
                            <div class="text-on-surface-variant italic text-xs py-1">Atendimento registrado no sistema. Sem ações pendentes.</div>
                        ` : ''}
                    </div>
                </div>
            </div>
        </div>

        <!-- Seção Especial Auditoria: Divergências da Auditoria (OS concluída, rejeitada ou já auditada) -->
        ${showAuditoriaBlock ? `
        <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-1.5">
            <strong class="text-xs font-bold text-secondary flex items-center gap-1">
                <span class="material-symbols-outlined text-[16px]">fact_check</span>
                <span>Divergências da Auditoria</span>
            </strong>
            ${item.isDireto ? `
                <div class="p-3 bg-amber-50 border border-amber-200/80 rounded-xl text-xs text-amber-900 flex items-center gap-2 font-medium">
                    <span class="material-symbols-outlined text-[18px] text-amber-600">info</span>
                    <span>Atendimento Direto — Isento de conferência de critérios de auditoria.</span>
                </div>
            ` : `
                <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                    ${auditBadgesHtml}
                </div>
            `}
        </div>
        ` : ''}

        <!-- Seção 2: Observações de Abertura (Munícipe / Solicitante) -->
        ${(() => {
            const obsIni = (item.observacaoInicial || (item.raw && (item.raw.observacao_inicial || item.raw.observacao || item.raw.observacoes)) || (!item.isDireto ? item.descricao : '') || '').trim();
            const obsFin = (item.observacaoFinal || (item.raw && (item.raw.observacao_final || item.raw.justificativa)) || '').trim();
            const justStatus = (item.justificativaStatus || (item.raw && item.raw.justificativa_status) || '').trim();

            const escapeHtmlReab = (str) => String(str || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');

            const rawFotosReab = item.fotosReabertura ?? item.rawRow?.fotos_reabertura ?? item.raw?.fotos_reabertura ?? [];
            let fotosReaberturaRawList = [];
            if (Array.isArray(rawFotosReab)) {
                fotosReaberturaRawList = rawFotosReab;
            } else if (typeof rawFotosReab === 'string' && rawFotosReab.trim()) {
                const trimmedReab = rawFotosReab.trim();
                if (trimmedReab.startsWith('[')) {
                    try {
                        const parsed = JSON.parse(trimmedReab);
                        if (Array.isArray(parsed)) fotosReaberturaRawList = parsed;
                    } catch (e) {}
                } else {
                    fotosReaberturaRawList = [trimmedReab];
                }
            }
            const fotosReaberturaList = fotosReaberturaRawList
                .map(f => {
                    if (!f) return null;
                    const url = typeof f === 'string' ? f.trim() : (typeof f.url === 'string' ? f.url.trim() : '');
                    if (!url || url === 'null' || url === 'undefined') return null;
                    const comentario = (typeof f === 'object' && typeof f.comentario === 'string') ? f.comentario.trim() : '';
                    return { url, comentario };
                })
                .filter(Boolean);

            const stLower = String(item.rawStatus || item.status || '').toLowerCase();
            const isReaberturaStatus = stLower.includes('abert') || item.normalizedStatus === 'aberto';
            const showFotosReabertura = isReaberturaStatus && fotosReaberturaList.length > 0;

            if (!obsIni && !justStatus && !showFotosReabertura) return '';

            let bodyObs = obsIni ? `<div>${obsIni.replace(/\n/g, '<br/>')}</div>` : '';
            const hasJustStatusBlock = Boolean(justStatus && justStatus !== obsIni);
            if (hasJustStatusBlock) {
                let labelJust = '⚖️ Justificativa de Status:';
                if (stLower.includes('abert')) labelJust = '🔄 Motivo da Reabertura:';
                else if (stLower.includes('cancel')) labelJust = '🚫 Motivo do Cancelamento:';
                else if (stLower.includes('rejeit')) labelJust = '❌ Motivo da Rejeição:';
                else if (stLower.includes('bloq')) labelJust = '🔒 Motivo do Bloqueio:';
                bodyObs += `<div class="${bodyObs ? 'mt-2 pt-2 border-t border-outline-variant/50' : ''}"><b class="text-amber-800 font-semibold">${labelJust}</b> ${justStatus.replace(/\n/g, '<br/>')}</div>`;
            }

            if (showFotosReabertura) {
                const prot = String(item.protocolo || item.id || 'OS').trim();
                window._fotosReaberturaModalCache = window._fotosReaberturaModalCache || {};
                window._fotosReaberturaModalCache[prot] = fotosReaberturaList.map((f, idx) => ({
                    url: f.url,
                    titulo: f.comentario ? `Prova da Reabertura ${idx + 1} — ${f.comentario}` : `Prova da Reabertura ${idx + 1}`
                }));
                const safeProtEncoded = encodeURIComponent(prot).replace(/'/g, '%27');
                const hasAnyComment = fotosReaberturaList.some(f => Boolean(f.comentario));
                const thumbsHtml = fotosReaberturaList.map((f, idx) => {
                    const thumbUrl = window.cloudinaryService?.otimizarUrl(f.url, { width: 240 }) || f.url;
                    const safeThumbUrl = escapeHtmlReab(thumbUrl);
                    const tituloFoto = f.comentario ? `Prova da Reabertura ${idx + 1} — ${f.comentario}` : `Prova da Reabertura ${idx + 1}`;
                    const safeAlt = escapeHtmlReab(tituloFoto);
                    if (hasAnyComment) {
                        const safeComment = f.comentario ? escapeHtmlReab(f.comentario) : '';
                        return `
                        <div onclick="window.abrirFotosReaberturaOS(decodeURIComponent('${safeProtEncoded}'), ${idx})" class="w-36 flex flex-col rounded-lg overflow-hidden border border-outline-variant bg-surface-container-lowest shadow-2xs cursor-pointer hover:opacity-95 transition-opacity">
                            <img src="${safeThumbUrl}" alt="${safeAlt}" loading="lazy" class="w-full h-20 object-cover" />
                            ${safeComment ? `<div class="p-1.5 text-[10.5px] text-on-surface-variant leading-snug break-words border-t border-outline-variant/40">${safeComment}</div>` : ''}
                        </div>`;
                    }
                    return `<img src="${safeThumbUrl}" alt="${safeAlt}" loading="lazy" onclick="window.abrirFotosReaberturaOS(decodeURIComponent('${safeProtEncoded}'), ${idx})" class="w-16 h-16 object-cover rounded-lg border cursor-pointer hover:opacity-90" />`;
                }).join('');

                bodyObs += `
                <div class="${hasJustStatusBlock ? 'mt-2' : (bodyObs ? 'mt-2 pt-2 border-t border-outline-variant/50' : '')} not-italic">
                    <div class="text-[11px] font-semibold text-amber-900 mb-1.5 flex items-center gap-1">
                        <span class="material-symbols-outlined text-[14px] text-amber-700">photo_library</span>
                        <span>Provas da Reabertura (${fotosReaberturaList.length})</span>
                    </div>
                    <div class="flex flex-wrap items-start gap-2">${thumbsHtml}</div>
                </div>`;
            }

            return `
            <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-1.5 min-w-0">
                <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                    <strong class="text-secondary font-bold flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-[16px]">chat</span>
                        <span>Observações de Abertura (Munícipe / Solicitante)</span>
                    </strong>
                </div>
                <div class="bg-surface-container-lowest p-2.5 rounded-lg border border-outline-variant/40 text-[11.5px] text-on-surface leading-relaxed italic min-w-0 break-words">
                    ${bodyObs}
                </div>
            </div>`;
        })()}

        <!-- Seção Especial: Detalhes da Praça Pública & Problemas Relatados (Exclusivo para Protocolos 'P') -->
        ${isPracaOS ? (() => {
            const pracaNome = item.pracaNome || item.rawRow?.praca_nome || 'Praça Pública / Área de Lazer';
            const enderecoPraca = item.endereco || item.rawRow?.endereco || 'Endereço não informado';
            const coordPraca = item.coordenadaInicial || item.coordenada || item.rawRow?.coordenada || '';
            const coordReparoPraca = item.coordenadaReparo || item.rawRow?.coordenada_reparo || '';
            
            // Tratamento detalhado da lista de problemas relatados
            let problemasArray = [];
            if (item.problemasList && Array.isArray(item.problemasList)) {
                problemasArray = item.problemasList;
            } else if (item.rawRow?.problemas) {
                const rawProb = item.rawRow.problemas;
                if (Array.isArray(rawProb)) problemasArray = rawProb;
                else if (typeof rawProb === 'string' && (rawProb.trim().startsWith('[') || rawProb.trim().startsWith('{'))) {
                    try { problemasArray = JSON.parse(rawProb.trim()); } catch(e) {}
                }
            }

            // Fallback se não for array de objetos: utiliza problemaInicial
            const fallbackProbText = item.problemaInicial || item.problema || (item.rawRow && (item.rawRow.problema_inicial || item.rawRow.problema)) || '';

            // Links de Navegação Maps / Waze
            let lat = null, lng = null;
            const coordAlvo = coordReparoPraca || coordPraca;
            if (coordAlvo) {
                const parts = String(coordAlvo).split(',').map(s => s.trim());
                if (parts.length >= 2) {
                    const pLat = parseFloat(parts[0]);
                    const pLng = parseFloat(parts[1]);
                    if (!isNaN(pLat) && !isNaN(pLng)) { lat = pLat; lng = pLng; }
                }
            }
            let gmaps = '#', waze = '#';
            if (lat !== null && lng !== null) {
                gmaps = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
                waze = `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
            } else if (enderecoPraca && !enderecoPraca.toLowerCase().includes('não informado')) {
                const enc = encodeURIComponent(enderecoPraca + (enderecoPraca.toLowerCase().includes('araraquara') ? '' : ', Araraquara - SP'));
                gmaps = `https://www.google.com/maps/search/?api=1&query=${enc}`;
                waze = `https://waze.com/ul?q=${enc}&navigate=yes`;
            }

            return `
            <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-2.5 min-w-0">
                <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex flex-wrap items-center justify-between gap-2">
                    <span class="flex items-center gap-1.5 text-emerald-800 font-bold min-w-0">
                        <span class="material-symbols-outlined text-[18px] text-emerald-600 shrink-0">park</span>
                        <span class="min-w-0 break-words">Identificação & Problemas Relatados da Praça</span>
                    </span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shadow-2xs shrink-0">
                        Praça Pública
                    </span>
                </div>

                <div class="p-2.5 sm:p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xs space-y-2.5 min-w-0">
                    <!-- Nome da Praça & Problemas Principais -->
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-outline-variant/40 pb-2">
                        <div class="min-w-0">
                            <span class="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider block">Logradouro / Espaço</span>
                            <span class="text-sm font-bold text-on-surface flex items-center gap-1.5 mt-0.5 min-w-0 break-words">
                                <span class="material-symbols-outlined text-[16px] text-emerald-600 shrink-0">location_city</span>
                                <span class="min-w-0 break-words">${pracaNome}</span>
                            </span>
                        </div>
                    </div>

                    <!-- Bloco de Problemas Relatados -->
                    <div class="space-y-1.5">
                        <span class="text-[10.5px] font-bold text-on-surface-variant flex items-center gap-1">
                            <span class="material-symbols-outlined text-[15px] text-amber-600">report_problem</span>
                            Problemas Relatados na Abertura:
                        </span>
                        
                        <div class="flex flex-wrap gap-1.5 pt-0.5">
                            ${(Array.isArray(problemasArray) && problemasArray.length > 0) ? problemasArray.map(p => {
                                const probNome = (typeof p === 'object' && p !== null) ? (p.problema || p.descricao || p.tipo || p.nome || 'Problema não especificado') : String(p);
                                const probQtd = (typeof p === 'object' && p !== null) ? (p.quantidade || p.qtd) : null;
                                return `
                                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-950 border border-amber-200 shadow-2xs max-w-full break-words">
                                    <span class="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0"></span>
                                    <span class="min-w-0 break-words">${probNome}</span>
                                    ${probQtd ? `<span class="bg-amber-200/80 text-amber-900 text-[10px] font-bold px-1.5 py-0.2 rounded-full shrink-0">Qtd: ${probQtd}</span>` : ''}
                                </span>
                                `;
                            }).join('') : `
                                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-950 border border-amber-200 shadow-2xs max-w-full break-words">
                                    <span class="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0"></span>
                                    <span class="min-w-0 break-words">${fallbackProbText || 'Nenhum problema detalhado'}</span>
                                </span>
                            `}
                        </div>
                    </div>

                    <!-- Localização & Coordenadas -->
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1 border-t border-outline-variant/40 text-xs">
                        <div class="space-y-1 min-w-0 break-words">
                            <div><b class="text-on-surface-variant">Endereço:</b> <span class="font-medium text-on-surface">${enderecoPraca}</span></div>
                            ${coordReparoPraca ? `<div><b class="text-on-surface-variant">Coordenada Reparo:</b> <span class="font-mono text-emerald-800 text-[11px] break-all">${coordReparoPraca}</span></div>` : ''}
                        </div>

                        ${(gmaps !== '#' || waze !== '#') ? `
                        <div class="flex flex-col justify-end items-start md:items-end gap-1.5 pt-1 md:pt-0">
                            <span class="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Navegação GPS:</span>
                            <div class="flex flex-wrap items-center gap-2">
                                <a href="${gmaps}" target="_blank" class="inline-flex items-center gap-1 px-3 py-1.5 sm:px-2.5 sm:py-1 min-h-[40px] sm:min-h-0 rounded-lg text-[11px] font-semibold bg-secondary-fixed/50 text-secondary hover:bg-secondary-fixed border border-secondary/30 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[13px] text-secondary">map</span>
                                    <span>Google Maps</span>
                                    <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                </a>
                                <a href="${waze}" target="_blank" class="inline-flex items-center gap-1 px-3 py-1.5 sm:px-2.5 sm:py-1 min-h-[40px] sm:min-h-0 rounded-lg text-[11px] font-semibold bg-cyan-50 text-cyan-800 hover:bg-cyan-100 border border-cyan-200 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[13px] text-cyan-600">navigation</span>
                                    <span>Waze</span>
                                    <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                </a>
                            </div>
                        </div>
                        ` : ''}
                    </div>
                </div>
            </div>
            `;
        })() : ''}

        <!-- Seção 3: Pontos de Manutenção (Exclusivo para Protocolos Viários 'I') -->
        ${!isPracaOS ? `
        <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-2 min-w-0">
            <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex flex-wrap items-center justify-between gap-2">
                <span class="flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-[16px]">location_on</span>
                    <span>Pontos de Manutenção (${(item.pontosDetalhados || []).length})</span>
                </span>
                <button type="button" 
                        onclick="window.abrirMapaPontosManutencao ? window.abrirMapaPontosManutencao('${item.protocolo || item.id}', event) : window.abrirMapaPonto('${item.protocolo || item.id}', 0, event)" 
                        class="inline-flex items-center gap-1 px-3 py-1.5 sm:px-2.5 sm:py-1 min-h-[40px] sm:min-h-0 rounded-lg text-[11px] font-semibold bg-secondary/10 hover:bg-secondary/20 text-secondary border border-secondary/30 transition-all cursor-pointer active:scale-95 shadow-2xs" 
                        title="Ver todos os pontos de manutenção e comparar distâncias no mapa Mapbox">
                    <span class="material-symbols-outlined text-[14px]">map</span>
                    <span>Ver no Mapa</span>
                </button>
            </div>

            <!-- Lista Estruturada dos Pontos -->
            <div class="space-y-2">
                ${(item.pontosDetalhados || []).map((p, pIdx) => {
                    const isRealAddr = (val) => window.ChamadoModel ? window.ChamadoModel.isRealAddress(val) : (val && !String(val).toLowerCase().includes('coord'));

                    const buildNavLinks = (coordVal, enderecoVal) => {
                        let lat = null, lng = null;
                        if (coordVal) {
                            if (typeof coordVal === 'string') {
                                const parts = coordVal.split(',').map(s => s.trim());
                                if (parts.length >= 2) {
                                    const pLat = parseFloat(parts[0]);
                                    const pLng = parseFloat(parts[1]);
                                    if (!isNaN(pLat) && !isNaN(pLng) && pLat !== 0 && pLng !== 0) { lat = pLat; lng = pLng; }
                                }
                            } else if (typeof coordVal === 'object' && coordVal.lat && coordVal.lng) {
                                const pLat = parseFloat(coordVal.lat);
                                const pLng = parseFloat(coordVal.lng);
                                if (!isNaN(pLat) && !isNaN(pLng) && pLat !== 0 && pLng !== 0) { lat = pLat; lng = pLng; }
                            }
                        }
                        let gmaps = '#', waze = '#';
                        if (lat !== null && lng !== null) {
                            gmaps = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
                            waze = `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
                        } else if (isRealAddr(enderecoVal)) {
                            const addr = String(enderecoVal).trim();
                            const queryEnc = encodeURIComponent(addr + (addr.toLowerCase().includes('araraquara') ? '' : ', Araraquara - SP'));
                            gmaps = `https://www.google.com/maps/search/?api=1&query=${queryEnc}`;
                            waze = `https://waze.com/ul?q=${queryEnc}&navigate=yes`;
                        }
                        return { hasNav: (lat !== null || isRealAddr(enderecoVal)), gmaps, waze };
                    };

                    const isAddrValid = isRealAddr(item.endereco) ? item.endereco : '';
                    const endIniVal = p.enderecoInicial || isAddrValid || '';
                    const endFinVal = p.enderecoFinal || '';
                    const hasIni = p.hasInicialData || (pIdx === 0 && Boolean(p.plaquetaInicial || item.plaquetaInicial || item.plaqueta));
                    const rawIniList = Array.isArray(item.rawPontosInicial) 
                        ? item.rawPontosInicial 
                        : (typeof item.rawPontosInicial === 'string' ? (JSON.parse(item.rawPontosInicial || '[]') || []) : []);
                    const rawPtIni = (rawIniList && rawIniList[pIdx]) ? rawIniList[pIdx] : null;
                    const isAberturaCompartilhada = Boolean(
                        p.isAberturaCompartilhada ||
                        (rawPtIni && (rawPtIni.usarMesmoEndereco || rawPtIni.usar_mesmo_endereco))
                    );

                    const navIni = hasIni ? buildNavLinks(p.coordenadaInicial, endIniVal) : (isAberturaCompartilhada && p.coordenadaInicial ? buildNavLinks(p.coordenadaInicial, endIniVal) : { hasNav: false });
                    const navFin = p.hasFinalData ? buildNavLinks(p.coordenadaFinal, endFinVal) : { hasNav: false };

                    // Cálculo da distância individual do ponto (abertura -> fechamento)
                    let pDistBadge = '';
                    if (!item.isDireto && window.ChamadoModel && typeof window.ChamadoModel.calcularDistanciaMetros === 'function') {
                        const coordIniVal = (p.coordenadaInicial && p.coordenadaInicial !== 'Não informada' && p.coordenadaInicial !== 'Sem coordenadas') 
                            ? p.coordenadaInicial 
                            : (item.coordenadaInicial || null);
                        const coordFinVal = (p.coordenadaFinal && p.coordenadaFinal !== 'Não informada' && p.coordenadaFinal !== 'Sem coordenadas') 
                            ? p.coordenadaFinal 
                            : (pIdx === 0 ? item.coordenadaReparo : null);
                        if (coordIniVal && coordFinVal) {
                            const pDistM = window.ChamadoModel.calcularDistanciaMetros(coordIniVal, coordFinVal);
                            if (pDistM !== null && !isNaN(pDistM)) {
                                const distTxt = pDistM < 1000 ? `${Math.round(pDistM)}m` : `${(pDistM / 1000).toFixed(1)}km`;
                                const isDiv = pDistM > 100;
                                const colorCls = isDiv 
                                    ? 'bg-rose-100 text-rose-800 border-rose-200 font-bold' 
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 font-medium';
                                pDistBadge = `
                                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-mono border ${colorCls} shadow-2xs" title="Distância entre a coordenada de abertura e de reparo do Ponto #${p.numero}: ${Math.round(pDistM)} metros ${isDiv ? '(superior a 100m - Divergente)' : '(dentro do limite de 100m)'}">
                                        <span class="material-symbols-outlined text-[13px]">straighten</span>
                                        <span>Distância: <b>${distTxt}</b></span>
                                    </span>
                                `;
                            }
                        }
                    }

                    return `
                    <div class="p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xs space-y-2 min-w-0">
                        <div class="flex items-center justify-between gap-2 border-b border-outline-variant/30 pb-1 flex-wrap">
                            <div class="flex flex-wrap items-center gap-2 min-w-0">
                                <div class="flex items-center gap-1.5 font-bold text-secondary text-xs">
                                    <span class="material-symbols-outlined text-[15px]">pin_drop</span>
                                    <span>Ponto #${p.numero}</span>
                                </div>
                                ${pDistBadge}
                            </div>
                            ${p.hasFinalData ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">Concluído</span>` : `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">Abertura / Pendente</span>`}
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                            ${hasIni ? `
                                <div class="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/70 space-y-1 text-xs flex flex-col justify-between h-full min-w-0 break-words">
                                    <div class="space-y-1 min-w-0">
                                        <div class="font-bold text-on-surface-variant text-xs border-b border-outline-variant/50 pb-1">📌 Abertura (Inicial)</div>
                                        <div><b class="text-on-surface-variant">Plaqueta:</b> <span class="font-semibold text-on-surface">${(p.plaquetaInicial && p.plaquetaInicial !== 'Não informada') ? p.plaquetaInicial : (pIdx === 0 ? (item.plaquetaInicial || item.plaqueta || 'Não informada') : 'Não informada')}</span></div>
                                        ${!isRealAddr(endIniVal) ? `<div><b class="text-on-surface-variant">Coordenada:</b> <span class="font-medium text-on-surface break-all">${(p.coordenadaInicial && p.coordenadaInicial !== 'Não informada') ? p.coordenadaInicial : (pIdx === 0 ? (item.coordenadaInicial || item.coordenada || 'Não informada') : 'Não informada')}</span></div>` : ''}
                                        <div><b class="text-on-surface-variant">Problema:</b> <span class="font-medium text-on-surface">${(p.problemaInicial && p.problemaInicial !== 'Não informado') ? p.problemaInicial : (pIdx === 0 ? (item.problemaInicial || item.problema || 'Não informado') : 'Não informado')}</span></div>
                                        ${isRealAddr(endIniVal) ? `<div><b class="text-on-surface-variant">Endereço:</b> <span class="font-medium text-on-surface">${endIniVal}</span></div>` : ''}
                                    </div>
                                    ${navIni.hasNav ? `
                                    <div class="flex flex-wrap items-center gap-2 pt-1.5 border-t border-outline-variant/50 mt-1.5">
                                        <span class="text-[10.5px] font-semibold text-on-surface-variant flex items-center gap-0.5">
                                            <span class="material-symbols-outlined text-[13px]">explore</span> Navegar:
                                        </span>
                                        <a href="${navIni.gmaps}" target="_blank" class="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded-md text-[10.5px] font-semibold bg-secondary-fixed/80 text-secondary hover:bg-secondary-fixed-dim border border-secondary/30 active:scale-95 transition-all cursor-pointer shadow-2xs">
                                            <span class="material-symbols-outlined text-[12px] text-secondary">map</span>
                                            <span>Maps</span>
                                            <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                        </a>
                                        <a href="${navIni.waze}" target="_blank" class="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded-md text-[10.5px] font-semibold bg-cyan-100/80 text-cyan-800 hover:bg-cyan-200 border border-cyan-200/80 active:scale-95 transition-all cursor-pointer shadow-2xs">
                                            <span class="material-symbols-outlined text-[12px] text-cyan-600">navigation</span>
                                            <span>Waze</span>
                                            <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                        </a>
                                    </div>
                                    ` : ''}
                                </div>
                            ` : (isAberturaCompartilhada ? `
                                <div class="p-2.5 rounded-lg bg-surface-container-low/60 border border-dashed border-outline-variant text-xs flex flex-col justify-between h-full space-y-1 min-w-0 break-words">
                                    <div class="space-y-1 min-w-0">
                                        <div class="font-bold text-on-surface-variant text-xs border-b border-outline-variant/50 pb-1 flex flex-wrap items-center justify-between gap-1">
                                            <span>📌 Abertura Compartilhada</span>
                                            <span class="text-[10px] font-normal text-on-surface-variant">Ponto adicional</span>
                                        </div>
                                        <div><b class="text-on-surface-variant">Endereço Base:</b> <span class="font-medium text-on-surface-variant">${isRealAddr(endIniVal) ? endIniVal : (isRealAddr(item.endereco) ? item.endereco : 'Mesmo local da OS')}</span></div>
                                        <div><b class="text-on-surface-variant">Problema Solicitado:</b> <span class="font-medium text-on-surface-variant">${item.problemaInicial || 'Não informado'}</span></div>
                                        ${(!isRealAddr(endIniVal) && !isRealAddr(item.endereco)) ? `<div><b class="text-on-surface-variant">Coord. Abertura:</b> <span class="font-mono text-[11px] text-on-surface-variant break-all">${item.coordenadaInicial || 'Não informada'}</span></div>` : ''}
                                    </div>
                                    <div class="text-[10px] text-on-surface-variant italic pt-1 border-t border-outline-variant/40">
                                        Ponto adicional atendido na mesma ordem de serviço.
                                    </div>
                                </div>
                            ` : `
                                <div class="p-2.5 rounded-lg bg-surface-container-low/70 border border-dashed border-outline-variant text-xs flex flex-col items-center justify-center text-center space-y-1 text-on-surface-variant/70 italic h-full py-4">
                                    <span class="material-symbols-outlined text-[20px] text-on-surface-variant/50">location_off</span>
                                    <span class="font-medium text-on-surface-variant text-xs">Sem dados de abertura</span>
                                    <span class="text-[10px] text-on-surface-variant/70">Ponto atendido no fechamento #${p.fechamento || p.numeroFechamento || 1}</span>
                                </div>
                            `)}
                            ${p.hasFinalData ? `
                                 <div class="p-2.5 rounded-lg bg-emerald-50/40 border border-emerald-200/80 space-y-1 text-xs flex flex-col justify-between h-full min-w-0 break-words">
                                    <div class="space-y-1 min-w-0">
                                        <div class="font-bold text-emerald-800 text-xs border-b border-emerald-200/60 pb-1">✅ Fechamento #${p.fechamento || p.numeroFechamento || 1}</div>
                                        <div><b class="text-on-surface-variant">Plaqueta:</b> <span class="font-semibold text-emerald-900">${(p.plaquetaFinal && p.plaquetaFinal !== 'Não informada') ? p.plaquetaFinal : (pIdx === 0 ? (item.plaquetaFinal || 'Não informada') : 'Não informada')}</span></div>
                                        <div class="flex items-center gap-1.5 flex-wrap">
                                            <div class="min-w-0 break-words"><b class="text-on-surface-variant">Coordenada:</b> <span class="font-medium text-emerald-900 break-all">${(p.coordenadaFinal && p.coordenadaFinal !== 'Não informada') ? p.coordenadaFinal : (pIdx === 0 ? (item.coordenadaReparo || 'Não informada') : 'Não informada')}</span></div>
                                            ${p.precisaoGpsMetros !== null && p.precisaoGpsMetros !== undefined ? `
                                                <span class="inline-flex items-center gap-0.5 text-[9.5px] font-bold px-1.5 py-0.5 rounded-full ${p.precisaoGpsMetros <= 20 ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : (p.precisaoGpsMetros <= 50 ? 'bg-secondary-fixed text-on-secondary-fixed-variant border border-secondary/30' : (p.precisaoGpsMetros <= 100 ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-rose-100 text-rose-800 border border-rose-200'))}" title="Precisão do sinal GPS capturado pelo operador">
                                                    <span>🎯 ±${Math.round(p.precisaoGpsMetros)}m</span>
                                                </span>
                                            ` : ''}
                                        </div>
                                        <div><b class="text-on-surface-variant">Problema:</b> <span class="font-medium text-emerald-900">${(p.problemaEncontrado && p.problemaEncontrado !== 'Não informado') ? p.problemaEncontrado : (pIdx === 0 ? (item.problemaEncontrado || 'Não informado') : 'Não informado')}</span></div>
                                        ${isRealAddr(endFinVal) ? `<div><b class="text-on-surface-variant">Endereço Reparo:</b> <span class="font-medium text-emerald-900">${endFinVal}</span></div>` : ''}
                                        ${p.posteId ? `
                                        <div class="mt-1 px-2 py-1 rounded-md bg-purple-50/70 border border-purple-200/80 text-xs">
                                            <div class="flex flex-wrap items-center justify-between gap-1.5">
                                                <span class="inline-flex items-center gap-1 font-bold text-purple-900 text-[11px] leading-tight">
                                                    <span class="material-symbols-outlined text-purple-700 select-none" style="font-size: 13px; line-height: 1;">electric_bolt</span>
                                                    <span>Poste #${p.posteId}</span>
                                                </span>
                                                ${p.posteDistanciaMetros !== null && p.posteDistanciaMetros !== undefined ? `
                                                    <span class="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 leading-none shrink-0" title="Distância entre o GPS do operador e o Poste Selecionado">
                                                        ${p.posteDistanciaMetros}m do reparo
                                                    </span>
                                                ` : ''}
                                            </div>
                                            ${(p.posteLat && p.posteLng) ? `
                                                <div class="mt-1 pt-0.5 border-t border-purple-200/50 flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono text-purple-900/80 leading-tight">
                                                    <span class="truncate min-w-0" title="Coordenadas do poste">${Number(p.posteLat).toFixed(6)}, ${Number(p.posteLng).toFixed(6)}</span>
                                                    <a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.posteLat},${p.posteLng}" target="_blank" class="inline-flex items-center gap-0.5 px-2 py-1 sm:px-1.5 sm:py-0.5 min-h-[36px] sm:min-h-0 rounded text-[9.5px] font-sans font-semibold bg-surface-container-lowest hover:bg-amber-50 text-amber-800 hover:text-amber-900 border border-amber-300 active:scale-95 transition-all cursor-pointer shrink-0 shadow-2xs leading-none" title="Ver Poste no Street View 360°">
                                                        <span class="material-symbols-outlined text-amber-600 select-none" style="font-size: 11px; line-height: 1;">streetview</span>
                                                        <span>Street View</span>
                                                    </a>
                                                </div>
                                            ` : ''}
                                        </div>
                                        ${(() => {
                                            const postePlaq = String(p.postePlaquetaVinculada || p.poste_plaqueta_vinculada || '').trim().toUpperCase();
                                            const plqDigitada = String((p.plaquetaFinal && p.plaquetaFinal !== 'Não informada') ? p.plaquetaFinal : (pIdx === 0 ? (item.plaquetaFinal || '') : '')).trim().toUpperCase();
                                            const tags = [];

                                            if (postePlaq && postePlaq !== 'NÃO INFORMADA' && postePlaq !== 'SEM PLAQUETA') {
                                                const safePostePlaq = postePlaq.replace(/'/g, "\\'");
                                                tags.push(`
                                                    <button type="button"
                                                        onclick="event.stopPropagation(); window.abrirModalHistoricoPlaqueta?.('${safePostePlaq}')"
                                                        class="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[40px] sm:min-h-0 rounded-lg text-[10.5px] font-bold bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-300 active:scale-95 transition-all shadow-2xs cursor-pointer max-w-full"
                                                        title="Ver histórico da plaqueta vinculada ao poste (${postePlaq})">
                                                        <span class="material-symbols-outlined text-[13px] text-purple-700 shrink-0">history</span>
                                                        <span class="min-w-0 break-words">Histórico Poste: ${postePlaq}</span>
                                                        <span class="material-symbols-outlined text-[11px] text-purple-700 shrink-0">open_in_new</span>
                                                    </button>
                                                `);
                                            }

                                            if (plqDigitada && plqDigitada !== 'NÃO INFORMADA' && plqDigitada !== 'SEM PLAQUETA' && plqDigitada !== postePlaq) {
                                                const safePlqDigitada = plqDigitada.replace(/'/g, "\\'");
                                                tags.push(`
                                                    <button type="button"
                                                        onclick="event.stopPropagation(); window.abrirModalHistoricoPlaqueta?.('${safePlqDigitada}')"
                                                        class="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[40px] sm:min-h-0 rounded-lg text-[10.5px] font-bold bg-surface-container-low hover:bg-surface-container-high text-on-surface border border-outline-variant active:scale-95 transition-all shadow-2xs cursor-pointer max-w-full"
                                                        title="Ver histórico da plaqueta digitada pelo técnico (${plqDigitada})">
                                                        <span class="material-symbols-outlined text-[13px] text-on-surface-variant shrink-0">history</span>
                                                        <span class="min-w-0 break-words">Histórico Digitada: ${plqDigitada}</span>
                                                        <span class="material-symbols-outlined text-[11px] text-on-surface-variant shrink-0">open_in_new</span>
                                                    </button>
                                                `);
                                            }

                                            if (tags.length === 0) return '';
                                            return `<div class="flex flex-wrap items-center gap-2 mt-1.5">${tags.join('')}</div>`;
                                        })()}
                                        ` : (p.posteNaoEncontrado ? `
                                        <div class="mt-1 px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] text-amber-800 flex items-center gap-1">
                                            <span class="material-symbols-outlined text-amber-600 select-none" style="font-size: 13px; line-height: 1;">info</span>
                                            <span>Operador marcou poste não encontrado no mapa</span>
                                        </div>
                                        ` : '')}
                                    </div>
                                    ${navFin.hasNav ? `
                                    <div class="flex flex-wrap items-center gap-2 pt-1.5 border-t border-emerald-200/60 mt-1.5">
                                        <span class="text-[10.5px] font-semibold text-emerald-700 flex items-center gap-0.5">
                                            <span class="material-symbols-outlined text-[13px]">explore</span> Navegar:
                                        </span>
                                        <a href="${navFin.gmaps}" target="_blank" class="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded-md text-[10.5px] font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 active:scale-95 transition-all cursor-pointer shadow-2xs">
                                            <span class="material-symbols-outlined text-[12px] text-emerald-700">map</span>
                                            <span>Maps</span>
                                            <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                        </a>
                                        <a href="${navFin.waze}" target="_blank" class="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded-md text-[10.5px] font-semibold bg-cyan-100 text-cyan-800 hover:bg-cyan-200 border border-cyan-300 active:scale-95 transition-all cursor-pointer shadow-2xs">
                                            <span class="material-symbols-outlined text-[12px] text-cyan-600">navigation</span>
                                            <span>Waze</span>
                                            <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                        </a>
                                    </div>
                                    ` : ''}
                                    ${(() => {
                                        const plqVal = String((p.plaquetaFinal && p.plaquetaFinal !== 'Não informada') ? p.plaquetaFinal : (pIdx === 0 ? (item.plaquetaFinal || '') : '')).trim().toUpperCase();
                                        if (!plqVal || !Array.isArray(item.reincidencia30dInfo) || item.reincidencia30dInfo.length === 0) return '';
                                        const reincsPonto = item.reincidencia30dInfo.filter(r => String(r.plaqueta || '').trim().toUpperCase() === plqVal);
                                        if (reincsPonto.length === 0) return '';

                                        const escReinc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
                                        const fmtGarantia = (dias) => (window.MateriaisService && typeof window.MateriaisService.formatarGarantia === 'function')
                                            ? window.MateriaisService.formatarGarantia(dias)
                                            : `${dias}d`;

                                        const gruposMap = new Map();
                                        reincsPonto.forEach(r => {
                                            const protKey = String(r.protocoloAnterior || '').replace(/^#/, '').trim().toUpperCase();
                                            if (!protKey) return;
                                            if (!gruposMap.has(protKey)) {
                                                gruposMap.set(protKey, {
                                                    protocoloAnterior: r.protocoloAnterior,
                                                    plaqueta: r.plaqueta,
                                                    diasAtras: r.diasAtras,
                                                    itens: []
                                                });
                                            }
                                            const grp = gruposMap.get(protKey);
                                            if (r.diasAtras < grp.diasAtras) grp.diasAtras = r.diasAtras;
                                            grp.itens.push({
                                                material: r.material || 'Componente',
                                                garantiaStr: fmtGarantia(r.garantiaDias)
                                            });
                                        });

                                        const grupos = Array.from(gruposMap.values());
                                        if (grupos.length === 0) return '';
                                        return `
                                            <div class="flex flex-wrap items-center gap-2 pt-1.5 border-t border-rose-200/60 mt-1.5">
                                                ${grupos.map(g => {
                                                    const matsResumo = g.itens.map(it => `${it.material} (Gar. ${it.garantiaStr})`).join(', ');
                                                    const matsBtn = g.itens.map(it => `${escReinc(it.material)} [${escReinc(it.garantiaStr)}]`).join(' • ');
                                                    return `
                                                    <button type="button"
                                                        onclick="event.stopPropagation(); window.abrirDetalhesOSModal('${escReinc(g.protocoloAnterior)}')"
                                                        class="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 sm:py-1 min-h-[40px] sm:min-h-0 max-w-full min-w-0 break-words rounded-lg text-[10.5px] font-bold bg-rose-100 hover:bg-rose-200 text-rose-900 border border-rose-300 active:scale-95 transition-all shadow-2xs cursor-pointer text-left"
                                                        title="Abrir OS #${escReinc(g.protocoloAnterior)} reparada há ${g.diasAtras} dias (Plaqueta: ${escReinc(g.plaqueta)}) — ${escReinc(matsResumo)}">
                                                        <span class="material-symbols-outlined text-[13px] text-rose-700 shrink-0">warning</span>
                                                        <span>Reincidente: OS #${escReinc(g.protocoloAnterior)}</span>
                                                        <span class="text-[9.5px] font-semibold text-rose-900/90 min-w-0 break-words">— ${matsBtn}</span>
                                                        <span class="text-[9.5px] font-bold text-rose-800 bg-white/90 px-1.5 py-0.2 rounded border border-rose-200 shrink-0">(${g.diasAtras}d atrás)</span>
                                                        <span class="material-symbols-outlined text-[11px] text-rose-700 shrink-0">open_in_new</span>
                                                    </button>
                                                `;
                                                }).join('')}
                                            </div>
                                        `;
                                    })()}
                                </div>
                            ` : `
                                <div class="p-2.5 rounded-lg bg-amber-50/50 border border-dashed border-amber-300 text-xs flex flex-col items-center justify-center text-center space-y-1 text-amber-700 italic h-full py-4">
                                    <span class="material-symbols-outlined text-[22px] text-amber-500">pending_actions</span>
                                    <span class="font-semibold text-amber-800 text-xs">Aguardando Conclusão</span>
                                    <span class="text-[10.5px] text-amber-600">Ponto pendente de reparo/fechamento em campo.</span>
                                </div>
                            `}
                        </div>
                    </div>
                    `;
                }).join('')}
            </div>
        </div>
        ` : ''}

        <!-- Seção: Gestão de Sessões de Trabalho & Equipe (Praça Pública / Manutenção) -->
        ${(isPracaOS || (item.sessoesList && item.sessoesList.length > 0)) ? `
        <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-2 min-w-0">
            <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex flex-wrap items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 text-secondary font-bold">
                    <span class="material-symbols-outlined text-[18px]">groups</span>
                    <span>Gestão de Sessões & Equipe</span>
                </span>
                ${item.tempoTotalFormatado ? `
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-secondary-fixed text-on-secondary-fixed-variant border border-secondary/30 shadow-2xs">
                    ⏱️ Tempo Total: ${item.tempoTotalFormatado}
                </span>
                ` : ''}
            </div>
            
            ${(item.sessoesList && item.sessoesList.length > 0) ? `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                ${item.sessoesList.map(s => {
                    const st = (s.status || '').toUpperCase();
                    const isEmAndamento = st.includes('ANDAMENTO');
                    const isDesconsiderada = Boolean(s.desconsiderada);
                    const badgeBg = isDesconsiderada 
                        ? 'bg-rose-100 text-rose-800 border-rose-300' 
                        : (isEmAndamento ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-emerald-100 text-emerald-800 border-emerald-300');
                    const iconStr = isDesconsiderada ? 'block' : (isEmAndamento ? 'play_arrow' : 'task_alt');
                    const dataInc = s.inicioStr || 'Sem início registrado';
                    const dataFim = s.fimStr || (isEmAndamento ? 'Em andamento...' : 'Concluída');
                    const durStr = s.duracao_minutos ? (s.duracao_minutos >= 60 ? `${Math.floor(s.duracao_minutos/60)}h ${s.duracao_minutos%60}min (${s.duracao_minutos} min)` : `${s.duracao_minutos} min`) : '';

                    const fotoEnt = s.foto_entrada || s.foto;
                    const fotoSai = s.foto_saida;
                    const fEntIdx = fotoEnt && item.fotosEvidencias ? item.fotosEvidencias.findIndex(f => f.url === fotoEnt) : -1;
                    const fSaiIdx = fotoSai && item.fotosEvidencias ? item.fotosEvidencias.findIndex(f => f.url === fotoSai) : -1;

                    const fotosSessao = [];
                    if (fotoEnt) fotosSessao.push({ url: fotoEnt, titulo: `Sessão #${s.numero || 1} — Foto de Entrada` });
                    if (s.fotos_andamento && Array.isArray(s.fotos_andamento)) {
                        s.fotos_andamento.forEach((fAnd, faIdx) => {
                            if (fAnd) fotosSessao.push({ url: fAnd, titulo: `Sessão #${s.numero || 1} — Foto do Andamento #${faIdx + 1}` });
                        });
                    }
                    if (fotoSai) fotosSessao.push({ url: fotoSai, titulo: `Sessão #${s.numero || 1} — Foto de Saída` });
                    const sessaoFotosPayload = JSON.stringify(fotosSessao).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
                    const tituloSessaoModal = `OS #${item.protocolo || item.id} — Sessão #${s.numero || 1}`.replace(/'/g, '&#39;').replace(/"/g, '&quot;');

                    return `
                    <div class="p-2.5 sm:p-3 rounded-xl ${isDesconsiderada ? 'bg-surface-container-low/70 border border-dashed border-rose-300 opacity-80' : 'bg-surface-container-lowest border border-outline-variant/40 shadow-2xs'} flex flex-col justify-between space-y-2 min-w-0">
                        <div class="flex items-center justify-between gap-2 border-b ${isDesconsiderada ? 'border-rose-200' : 'border-outline-variant/40'} pb-1.5 flex-wrap">
                            <span class="font-bold text-[12px] ${isDesconsiderada ? 'text-on-surface-variant line-through' : 'text-on-surface'} flex items-center gap-1.5">
                                <span class="material-symbols-outlined text-[16px] ${isDesconsiderada ? 'text-rose-500' : 'text-secondary'}">${iconStr}</span>
                                Sessão #${s.numero || 1}
                            </span>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeBg}">
                                    ${isDesconsiderada ? 'DESCONSIDERADA' : (s.status || 'REGISTRADA')}
                                </span>
                                ${!item.travadaPagamento ? (isDesconsiderada ? (isAdminUser ? `
                                    <button type="button" onclick="window.alternarDesconsiderarSessao('${item.protocolo || item.id}', ${s.numero || 1}, false)" class="inline-flex items-center gap-1 px-2.5 py-1 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded-md text-[10px] font-bold bg-surface-container-lowest text-emerald-700 hover:bg-emerald-50 border border-emerald-300 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Reconsiderar esta sessão para cálculos de medição">
                                        <span class="material-symbols-outlined text-[12px]">undo</span>
                                        <span>Reconsiderar</span>
                                    </button>
                                ` : '') : ((isAdminUser || isManutentorUser) ? `
                                    <button type="button" onclick="window.alternarDesconsiderarSessao('${item.protocolo || item.id}', ${s.numero || 1}, true)" class="inline-flex items-center gap-1 px-2.5 py-1 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded-md text-[10px] font-bold bg-surface-container-lowest text-rose-700 hover:bg-rose-50 border border-rose-300 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Desconsiderar esta sessão dos cálculos de medição">
                                        <span class="material-symbols-outlined text-[12px]">block</span>
                                        <span>Desconsiderar</span>
                                    </button>
                                ` : '')) : ''}
                            </div>
                        </div>
                        
                        ${isDesconsiderada ? `
                        <div class="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[10.5px] text-rose-900 flex flex-wrap items-center justify-between gap-2 font-medium leading-relaxed">
                            <div class="flex items-start gap-1.5 min-w-0 flex-1">
                                <span class="material-symbols-outlined text-[15px] text-rose-600 shrink-0 mt-0.5">info</span>
                                <div class="min-w-0 break-words">
                                    <span>Esta sessão foi <b>desconsiderada</b> e não será contabilizada no cálculo de horas e materiais da medição.</span>
                                    ${s.motivo_desconsideracao ? `<br><span class="text-rose-800 text-[10px] italic">Motivo: "${s.motivo_desconsideracao}" ${s.desconsiderada_por ? `(por ${s.desconsiderada_por})` : ''}</span>` : ''}
                                </div>
                            </div>
                            ${(!item.travadaPagamento && !isAdminUser && isManutentorUser && window.prorrogacoesController) ? `
                            <div class="shrink-0">
                                ${window.prorrogacoesController.renderBotaoReavaliacao(item.protocolo || item.id, { alvo: 'sessao', numero_sessao: s.numero || 1 }, s.motivo_desconsideracao || '')}
                            </div>
                            ` : ''}
                        </div>
                        ` : ''}
                        
                        <div class="text-[11px] text-on-surface-variant space-y-1 min-w-0">
                            <div class="flex flex-wrap items-center justify-between gap-1.5">
                                <span><b class="text-on-surface-variant font-medium">Equipe:</b> <span class="font-semibold text-on-surface">${s.qtd_eletricistas || item.qtdEletricistas || 1} Eletricista(s)</span></span>
                                ${s.tecnico ? `<span class="text-on-surface-variant text-[10px] min-w-0 break-words"><b>Técnico:</b> ${s.tecnico}</span>` : ''}
                            </div>
                            <div class="bg-surface-container-low/80 p-1.5 rounded-lg border border-outline-variant/50 space-y-0.5 text-[10.5px] min-w-0 break-words">
                                <div><b class="text-on-surface-variant font-medium">Início:</b> ${dataInc}</div>
                                <div><b class="text-on-surface-variant font-medium">Fim:</b> ${dataFim}</div>
                            </div>
                            ${durStr ? `<div class="text-secondary font-bold text-[11px] pt-0.5">⏱️ Duração: ${durStr}</div>` : ''}
                            ${s.descricao_servico ? `
                            <div class="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200/80 text-[11px] text-emerald-950 space-y-0.5 min-w-0 break-words">
                                <b class="text-emerald-800 flex items-center gap-1 font-bold text-[10px]">
                                    <span class="material-symbols-outlined text-[13px] text-emerald-700">description</span>
                                    Descrição do Serviço:
                                </b>
                                <p class="whitespace-pre-line text-[10.5px] leading-tight font-medium text-on-surface break-words">${s.descricao_servico}</p>
                            </div>
                            ` : ''}
                            ${(s.coordenada_inicio || s.coordenada_fim) ? (() => {
                                const coordOs = item.coordenadaInicial || (item.rawPontos && item.rawPontos[0] && (item.rawPontos[0].coordenada_inicial || item.rawPontos[0].coordenada)) || item.coordenadaReparo || null;
                                
                                const calcDistOs = (coord) => {
                                    if (!coord || !coordOs || !window.ChamadoModel || typeof window.ChamadoModel.calcularDistanciaMetros !== 'function') return null;
                                    try {
                                        return window.ChamadoModel.calcularDistanciaMetros(coordOs, coord);
                                    } catch (e) {
                                        return null;
                                    }
                                };

                                const parseCoord = (cVal) => {
                                    if (!cVal) return null;
                                    if (typeof cVal === 'string') {
                                        const p = cVal.split(',').map(x => parseFloat(x.trim()));
                                        if (p.length >= 2 && !isNaN(p[0]) && !isNaN(p[1]) && p[0] !== 0 && p[1] !== 0) return { lat: p[0], lng: p[1] };
                                    } else if (typeof cVal === 'object' && cVal.lat && cVal.lng) {
                                        const lat = parseFloat(cVal.lat), lng = parseFloat(cVal.lng);
                                        if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) return { lat, lng };
                                    }
                                    return null;
                                };

                                const distIni = calcDistOs(s.coordenada_inicio);
                                const distFim = calcDistOs(s.coordenada_fim);
                                const parsedIni = parseCoord(s.coordenada_inicio);
                                const parsedFim = parseCoord(s.coordenada_fim);

                                const renderDistBadge = (distVal, label) => {
                                    if (distVal === null || isNaN(distVal)) return '';
                                    const isDiv = distVal > 100;
                                    const distTxt = distVal < 1000 ? `${Math.round(distVal)}m` : `${(distVal / 1000).toFixed(1)}km (${Math.round(distVal)}m)`;
                                    const badgeCls = isDiv 
                                        ? 'bg-rose-100 text-rose-800 border-rose-300 font-bold' 
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200 font-medium';
                                    const titleStr = `Distância do operador em relação ao local da OS na ${label}: ${Math.round(distVal)} metros ${isDiv ? '(superior ao limite de 100m)' : '(dentro do limite de 100m)'}`;
                                    return `
                                        <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-mono border ${badgeCls}" title="${titleStr}">
                                            <span class="material-symbols-outlined text-[11px]">${isDiv ? 'warning' : 'straighten'}</span>
                                            <span>OS: <b>${distTxt}</b></span>
                                        </span>
                                    `;
                                };

                                return `
                                <div class="text-[10px] text-on-surface-variant flex flex-col gap-1.5 pt-1.5 border-t border-outline-variant/30 min-w-0">
                                    ${s.coordenada_inicio ? `
                                        <div class="flex items-center justify-between gap-2 flex-wrap p-1.5 rounded-lg bg-surface-container-low border border-outline-variant/50 min-w-0">
                                            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                                <div class="min-w-0 break-all"><b class="text-on-surface-variant">📍 GPS Abertura:</b> <span class="font-mono text-[9.5px] text-on-surface-variant">${s.coordenada_inicio}</span></div>
                                                ${(s.precisao_gps_inicio !== null && s.precisao_gps_inicio !== undefined) ? `
                                                    <span class="inline-flex items-center text-[9px] font-bold px-1 py-0.2 rounded-full ${s.precisao_gps_inicio <= 20 ? 'bg-emerald-100 text-emerald-800' : (s.precisao_gps_inicio <= 50 ? 'bg-secondary-fixed text-on-secondary-fixed-variant' : 'bg-amber-100 text-amber-800')}" title="Precisão do GPS">±${Math.round(s.precisao_gps_inicio)}m</span>
                                                ` : ''}
                                                ${renderDistBadge(distIni, 'abertura')}
                                            </div>
                                            ${parsedIni ? `
                                            <div class="flex flex-wrap items-center gap-1.5">
                                                <a href="https://www.google.com/maps/search/?api=1&query=${parsedIni.lat},${parsedIni.lng}" target="_blank" class="inline-flex items-center gap-0.5 px-2.5 py-1 sm:px-1.5 sm:py-0.5 min-h-[36px] sm:min-h-0 rounded text-[9px] font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 transition-colors" title="Ver GPS da abertura no Google Maps">
                                                    <span>Maps</span>
                                                    <span class="material-symbols-outlined text-[9px]">open_in_new</span>
                                                </a>
                                                <a href="https://waze.com/ul?ll=${parsedIni.lat},${parsedIni.lng}&navigate=yes" target="_blank" class="inline-flex items-center gap-0.5 px-2.5 py-1 sm:px-1.5 sm:py-0.5 min-h-[36px] sm:min-h-0 rounded text-[9px] font-semibold bg-cyan-100 text-cyan-800 hover:bg-cyan-200 border border-cyan-300 transition-colors" title="Ver GPS da abertura no Waze">
                                                    <span>Waze</span>
                                                    <span class="material-symbols-outlined text-[9px]">open_in_new</span>
                                                </a>
                                            </div>
                                            ` : ''}
                                        </div>
                                    ` : ''}
                                    ${s.coordenada_fim ? `
                                        <div class="flex items-center justify-between gap-2 flex-wrap p-1.5 rounded-lg bg-surface-container-low border border-outline-variant/50 min-w-0">
                                            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                                <div class="min-w-0 break-all"><b class="text-on-surface-variant">📍 GPS Fechamento:</b> <span class="font-mono text-[9.5px] text-on-surface-variant">${s.coordenada_fim}</span></div>
                                                ${(s.precisao_gps_fim !== null && s.precisao_gps_fim !== undefined) ? `
                                                    <span class="inline-flex items-center text-[9px] font-bold px-1 py-0.2 rounded-full ${s.precisao_gps_fim <= 20 ? 'bg-emerald-100 text-emerald-800' : (s.precisao_gps_fim <= 50 ? 'bg-secondary-fixed text-on-secondary-fixed-variant' : 'bg-amber-100 text-amber-800')}" title="Precisão do GPS">±${Math.round(s.precisao_gps_fim)}m</span>
                                                ` : ''}
                                                ${renderDistBadge(distFim, 'fechamento')}
                                            </div>
                                            ${parsedFim ? `
                                            <div class="flex flex-wrap items-center gap-1.5">
                                                <a href="https://www.google.com/maps/search/?api=1&query=${parsedFim.lat},${parsedFim.lng}" target="_blank" class="inline-flex items-center gap-0.5 px-2.5 py-1 sm:px-1.5 sm:py-0.5 min-h-[36px] sm:min-h-0 rounded text-[9px] font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 transition-colors" title="Ver GPS do fechamento no Google Maps">
                                                    <span>Maps</span>
                                                    <span class="material-symbols-outlined text-[9px]">open_in_new</span>
                                                </a>
                                                <a href="https://waze.com/ul?ll=${parsedFim.lat},${parsedFim.lng}&navigate=yes" target="_blank" class="inline-flex items-center gap-0.5 px-2.5 py-1 sm:px-1.5 sm:py-0.5 min-h-[36px] sm:min-h-0 rounded text-[9px] font-semibold bg-cyan-100 text-cyan-800 hover:bg-cyan-200 border border-cyan-300 transition-colors" title="Ver GPS do fechamento no Waze">
                                                    <span>Waze</span>
                                                    <span class="material-symbols-outlined text-[9px]">open_in_new</span>
                                                </a>
                                            </div>
                                            ` : ''}
                                        </div>
                                    ` : ''}
                                </div>
                                `;
                            })() : ''}
                            ${(s.materiais && s.materiais.length > 0) ? `
                            <div class="pt-1.5 border-t border-outline-variant/30 text-[10px]">
                                <b class="text-on-surface-variant flex items-center gap-1 font-semibold mb-1">
                                    <span class="material-symbols-outlined text-[13px] text-on-surface-variant">inventory_2</span>
                                    Materiais da Sessão:
                                </b>
                                <div class="flex flex-wrap gap-1">
                                    ${(window.ChamadoModel ? window.ChamadoModel.parseMaterialsList(s.materiais) : (Array.isArray(s.materiais) ? s.materiais : [s.materiais])).map(mat => `<span class="px-1.5 py-0.5 rounded-md bg-secondary-fixed/50 text-on-secondary-fixed-variant border border-secondary/30 text-[9.5px] font-medium">${mat}</span>`).join('')}
                                </div>
                            </div>
                            ` : ''}
                        </div>

                        ${(fotoEnt || fotoSai || (s.fotos_andamento && s.fotos_andamento.length > 0)) ? `
                        <div class="pt-1.5 border-t border-outline-variant/40 space-y-1.5">
                            ${fotoEnt ? `
                            <div class="flex items-center gap-2 cursor-pointer group p-1 rounded-lg hover:bg-surface-container-low/80 transition-colors" onclick="${fEntIdx >= 0 ? `window.abrirGaleriaFotosModal('${item.protocolo}', ${fEntIdx})` : `window.abrirGaleriaFotosModal(${sessaoFotosPayload}, 0, '${tituloSessaoModal}')`}">
                                <div class="w-10 h-8 rounded-md overflow-hidden border border-outline-variant bg-primary-container flex-shrink-0 relative">
                                    <img src="${fotoEnt}" alt="Foto Entrada Sessão #${s.numero}" class="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                </div>
                                <div class="flex flex-col">
                                    <span class="text-[10.5px] font-semibold text-secondary group-hover:underline flex items-center gap-0.5">
                                        📷 Foto de Entrada
                                    </span>
                                </div>
                            </div>
                            ` : ''}

                            ${(s.fotos_andamento && Array.isArray(s.fotos_andamento)) ? s.fotos_andamento.map((fAnd, faIdx) => {
                                const fAndIdx = item.fotosEvidencias ? item.fotosEvidencias.findIndex(f => f.url === fAnd) : -1;
                                const sessaoAndIdx = fotosSessao.findIndex(f => f.url === fAnd);
                                return `
                                <div class="flex items-center gap-2 cursor-pointer group p-1 rounded-lg hover:bg-surface-container-low/80 transition-colors" onclick="${fAndIdx >= 0 ? `window.abrirGaleriaFotosModal('${item.protocolo}', ${fAndIdx})` : `window.abrirGaleriaFotosModal(${sessaoFotosPayload}, ${sessaoAndIdx >= 0 ? sessaoAndIdx : 0}, '${tituloSessaoModal}')`}">
                                    <div class="w-10 h-8 rounded-md overflow-hidden border border-outline-variant bg-primary-container flex-shrink-0 relative">
                                        <img src="${fAnd}" alt="Foto Andamento #${faIdx + 1} Sessão #${s.numero}" class="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                    </div>
                                    <div class="flex flex-col">
                                        <span class="text-[10.5px] font-semibold text-secondary group-hover:underline flex items-center gap-0.5">
                                            📷 Foto do Andamento #${faIdx + 1}
                                        </span>
                                    </div>
                                </div>
                                `;
                            }).join('') : ''}

                            ${fotoSai ? `
                            <div class="flex items-center gap-2 cursor-pointer group p-1 rounded-lg hover:bg-surface-container-low/80 transition-colors" onclick="${fSaiIdx >= 0 ? `window.abrirGaleriaFotosModal('${item.protocolo}', ${fSaiIdx})` : `window.abrirGaleriaFotosModal(${sessaoFotosPayload}, ${Math.max(0, fotosSessao.length - 1)}, '${tituloSessaoModal}')`}">
                                <div class="w-10 h-8 rounded-md overflow-hidden border border-outline-variant bg-primary-container flex-shrink-0 relative">
                                    <img src="${fotoSai}" alt="Foto Encerramento Sessão #${s.numero}" class="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                </div>
                                <div class="flex flex-col">
                                    <span class="text-[10.5px] font-semibold text-secondary group-hover:underline flex items-center gap-0.5">
                                        📷 Foto de Saída
                                    </span>
                                </div>
                            </div>
                            ` : ''}
                        </div>
                        ` : ''}
                    </div>
                    `;
                }).join('')}
            </div>
            ` : `
            <div class="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-on-surface-variant italic text-[11px]">
                Nenhuma sessão individual registrada para esta praça.
            </div>
            `}
        </div>
        ` : ''}



        <!-- Seção 3: Histórico de Fechamentos (Exclusivo para Protocolos Viários 'I') -->
        ${(() => {
            if (isPracaOS) return '';
            const fechList = (item.fechamentosList || []).filter(f => {
                if (!f) return false;
                // Se tiver id do banco (fechamentos_os), possui registro real
                if (f.id) return true;
                // Se for fechamento sintetizado/legado, só considera se possuir materiais, fotos, pontos ou relatório
                const mats = window.ChamadoModel ? window.ChamadoModel.parseMaterialsList(f.materiais) : (Array.isArray(f.materiais) ? f.materiais : (f.materiais ? [f.materiais] : []));
                const fotos = window.ChamadoModel ? window.ChamadoModel.parseClosurePhotos(f) : (Array.isArray(f.fotos) ? f.fotos : (f.fotos ? [f.fotos] : []));
                const pontos = Array.isArray(f.pontos) ? f.pontos : [];
                const temObs = Boolean((f.relatorioTecnico || f.relatorio_tecnico || f.observacoes || '').trim());
                return mats.length > 0 || fotos.length > 0 || pontos.length > 0 || temObs;
            });
            if (fechList.length === 0) return '';

            return `
            <div class="p-3 sm:p-3.5 bg-amber-50/60 border border-amber-200 rounded-xl space-y-3 text-xs min-w-0">
                <div class="font-bold text-amber-900 text-xs border-b border-amber-200/60 pb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span class="flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-[18px] text-amber-600">history</span>
                        <span>Histórico de Fechamentos (${fechList.length} registro${fechList.length > 1 ? 's' : ''})</span>
                    </span>
                    <span class="text-[10px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-200">
                        Histórico Auditável
                    </span>
                </div>
                
                <div class="space-y-3 pt-1">
                    ${fechList.map((f, fIdx) => {
                        const dataStr = f.data_fechamento ? new Date(f.data_fechamento).toLocaleString('pt-BR') : (f.dataFechamentoStr || 'Data não informada');
                        const numFech = f.numero || f.numero_fechamento || (fIdx + 1);
                        const isDesconsiderado = Boolean(f.desconsiderado);

                        const matsParsed = window.ChamadoModel ? window.ChamadoModel.parseMaterialsList(f.materiais) : [];
                        const fotosParsed = window.ChamadoModel ? window.ChamadoModel.parseClosurePhotos(f) : [];

                        const borderCard = isDesconsiderado ? 'border-dashed border-rose-300 bg-rose-50/20 opacity-85' : 'border-amber-200/90 bg-surface-container-lowest';
                        const badgeStatus = isDesconsiderado
                            ? '<span class="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded border border-rose-200">DESCONSIDERADO</span>'
                            : '<span class="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200">ATIVO</span>';

                        return `
                        <div class="p-2.5 sm:p-3 rounded-xl ${borderCard} shadow-2xs space-y-2.5 min-w-0">
                            <div class="flex flex-wrap items-center justify-between gap-2 font-bold text-amber-950 border-b ${isDesconsiderado ? 'border-rose-100' : 'border-amber-100'} pb-1.5">
                                <span class="flex items-center gap-1.5 text-[12.5px] ${isDesconsiderado ? 'line-through text-on-surface-variant' : ''}">
                                    <span class="material-symbols-outlined text-[16px] ${isDesconsiderado ? 'text-rose-500' : 'text-amber-600'}">${isDesconsiderado ? 'block' : 'task_alt'}</span>
                                    <span>Fechamento #${numFech}</span>
                                </span>
                                <div class="flex items-center gap-1.5 flex-wrap max-w-full">
                                    <span class="text-[10.5px] font-medium text-on-surface-variant bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200/60 max-w-full break-words">
                                        📅 ${dataStr} • 👤 ${f.operador || 'Técnico Responsável'}
                                    </span>
                                    ${badgeStatus}
                                    ${(f.id && !item.travadaPagamento) ? (isDesconsiderado ? (isAdminUser ? `
                                        <button type="button" onclick="window.alternarDesconsiderarFechamento('${f.id}', '${item.protocolo || item.id}', ${numFech}, false)" class="inline-flex items-center gap-1 px-2.5 py-1 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded-md text-[10px] font-bold bg-surface-container-lowest text-emerald-700 hover:bg-emerald-50 border border-emerald-300 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Reconsiderar este fechamento para cálculos de medição">
                                             <span class="material-symbols-outlined text-[12px]">undo</span>
                                             <span>Reconsiderar</span>
                                         </button>
                                        ` : '') : ((isAdminUser || isManutentorUser) ? `
                                        <button type="button" onclick="window.alternarDesconsiderarFechamento('${f.id}', '${item.protocolo || item.id}', ${numFech}, true)" class="inline-flex items-center gap-1 px-2.5 py-1 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded-md text-[10px] font-bold bg-surface-container-lowest text-rose-700 hover:bg-rose-50 border border-rose-300 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Desconsiderar este fechamento dos cálculos de medição">
                                             <span class="material-symbols-outlined text-[12px]">block</span>
                                             <span>Desconsiderar</span>
                                        </button>
                                        ` : '')) : ''}
                                </div>
                            </div>

                            ${isDesconsiderado ? `
                            <div class="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[10.5px] text-rose-900 flex flex-wrap items-center justify-between gap-2 font-medium leading-relaxed">
                                <div class="flex items-start gap-1.5 min-w-0 flex-1">
                                    <span class="material-symbols-outlined text-[15px] text-rose-600 shrink-0 mt-0.5">info</span>
                                    <div class="min-w-0 break-words">
                                        <span>Este fechamento foi <b>desconsiderado</b> e seus materiais não serão computados na medição.</span>
                                        ${f.motivo_desconsideracao ? `<br><span class="text-rose-800 text-[10px] italic">Motivo: "${f.motivo_desconsideracao}" ${f.desconsiderado_por ? `(por ${f.desconsiderado_por})` : ''}</span>` : ''}
                                    </div>
                                </div>
                                ${(f.id && !item.travadaPagamento && !isAdminUser && isManutentorUser && window.prorrogacoesController) ? `
                                <div class="shrink-0">
                                    ${window.prorrogacoesController.renderBotaoReavaliacao(item.protocolo || item.id, { alvo: 'fechamento', fechamento_id: f.id, numero_fechamento: numFech }, f.motivo_desconsideracao || '')}
                                </div>
                                ` : ''}
                            </div>
                            ` : ''}

                            ${(f.relatorioTecnico || f.relatorio_tecnico || f.observacoes) ? `
                            <div class="text-[11px] text-on-surface-variant bg-surface-container-low p-2 rounded-lg border border-outline-variant/50 italic leading-relaxed min-w-0 break-words">
                                "${f.relatorioTecnico || f.relatorio_tecnico || f.observacoes}"
                            </div>` : ''}

                            <div class="p-2 rounded-lg bg-amber-50/40 border border-amber-200/50 space-y-1 text-xs min-w-0">
                                <div class="font-bold text-amber-900 text-[11px] flex items-center gap-1">
                                    <span class="material-symbols-outlined text-[14px] text-amber-700">inventory_2</span>
                                    <span>Materiais Utilizados neste Fechamento (${matsParsed.length}):</span>
                                </div>
                                ${matsParsed.length > 0 ? `
                                    <div class="flex flex-wrap gap-1.5 pt-1">
                                        ${matsParsed.map(mat => `
                                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-surface-container-lowest text-amber-950 border border-amber-200 shadow-2xs max-w-full break-words">
                                                <span class="w-1.5 h-1.5 rounded-full bg-amber-600 flex-shrink-0"></span>
                                                <span class="min-w-0 break-words">${mat}</span>
                                            </span>
                                        `).join('')}
                                    </div>
                                ` : `
                                    <div class="text-[11px] text-on-surface-variant italic pt-0.5">Nenhum material cadastrado para este fechamento.</div>
                                `}
                            </div>

                            <div class="p-2 rounded-lg bg-surface-container-low border border-outline-variant/50 space-y-1 text-xs">
                                <div class="font-bold text-on-surface-variant text-[11px] flex items-center justify-between">
                                    <span class="flex items-center gap-1">
                                        <span class="material-symbols-outlined text-[14px] text-on-surface-variant">photo_camera</span>
                                        <span>Fotos & Evidências (${fotosParsed.length}):</span>
                                    </span>
                                </div>
                                ${fotosParsed.length > 0 ? `
                                    <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-1">
                                        ${fotosParsed.map(fotoObj => {
                                            const fIdx = (item.fotosEvidencias || []).findIndex(f => f.urlOriginal === fotoObj.url || f.url === fotoObj.url);
                                            const clickAction = fIdx >= 0
                                                ? `window.abrirGaleriaFotosModal('${item.protocolo}', ${fIdx})`
                                                : `window.abrirGaleriaFotosModal ? window.abrirGaleriaFotosModal([{url:'${fotoObj.url}', titulo:'${fotoObj.titulo}'}], 0) : window.open('${fotoObj.url}', '_blank')`;
                                            return `
                                            <div class="relative group rounded-lg overflow-hidden border border-outline-variant cursor-pointer shadow-2xs hover:shadow-md transition-all aspect-video bg-primary-container" onclick="${clickAction}">
                                                <img src="${fotoObj.url}" alt="${fotoObj.titulo}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" loading="lazy" />
                                                <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-1.5">
                                                    <span class="text-[9.5px] font-semibold text-white truncate drop-shadow">${fotoObj.titulo}</span>
                                                </div>
                                                <div class="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity bg-black/60 text-white rounded p-0.5">
                                                    <span class="material-symbols-outlined text-[12px]">open_in_new</span>
                                                </div>
                                            </div>
                                            `;
                                        }).join('')}
                                    </div>
                                ` : `
                                    <div class="text-[11px] text-on-surface-variant italic pt-0.5">Nenhuma foto anexada a este fechamento.</div>
                                `}
                            </div>
                        </div>
                        `;
                    }).join('')}
                </div>
            </div>
            `;
        })()}



        <!-- Seção 4: Glosas & Penalidades Contratuais (Automáticas do TR e Administrativas) -->
        ${showGlosasBlock ? (() => {
            // Avalia infrações automáticas via MedicaoService se disponível
            let infracoesTR = [];
            const medService = (window.medicaoController && window.medicaoController.medicaoService) || this.medicaoService || (window.MedicaoService ? new window.MedicaoService() : null);
            if (medService && typeof medService.avaliarInfracoesOS === 'function') {
                try {
                    const avaliadas = medService.avaliarInfracoesOS(item) || [];
                    // Filtra apenas as automáticas (atraso_execucao, sem_plaqueta, etc.)
                    infracoesTR = avaliadas.filter(inf => !inf.isManualAdmin && inf.regraId !== 'personalizada');
                } catch (errInf) {
                    console.warn('⚠️ [OSController] Falha ao avaliar regras do TR:', errInf);
                }
            }

            const glosasManuais = item.glosas || [];
            const totalGlosasGeral = infracoesTR.length + glosasManuais.length;

            return `
            <div class="p-3 sm:p-3.5 bg-rose-50/40 border border-rose-200/80 rounded-xl space-y-3 text-xs min-w-0">
                <div class="font-bold text-rose-950 text-xs border-b border-rose-200/60 pb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span class="flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-[18px] text-rose-600">gavel</span>
                        <span>Glosas & Penalidades Contratuais (${totalGlosasGeral})</span>
                    </span>
                    ${(!isManutentorUser && !item.travadaPagamento) ? `
                    <button type="button" onclick="window.osController.abrirModalAplicarGlosa('${item.protocolo || item.id}')" class="inline-flex items-center gap-1 px-3 py-1.5 sm:px-2.5 sm:py-1 min-h-[40px] sm:min-h-0 rounded-lg text-[10.5px] font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-2xs transition-all active:scale-95 cursor-pointer">
                        <span class="material-symbols-outlined text-[13px]">add</span>
                        <span>Aplicar Glosa</span>
                    </button>
                    ` : ''}
                </div>

                <div id="containerListaGlosasOS" class="space-y-2">
                    ${totalGlosasGeral === 0 ? `
                        <div class="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-on-surface-variant italic text-[11px] flex flex-wrap items-center justify-between gap-2">
                            <span>Nenhuma glosa ou penalidade aplicável a este protocolo.</span>
                            <span class="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1 shrink-0">
                                <span class="material-symbols-outlined text-[12px]">verified</span> 100% Conforme
                            </span>
                        </div>
                    ` : ''}

                    <!-- 1. Glosas Automáticas Calculadas do Termo de Referência (TR) -->
                    ${infracoesTR.map((inf) => {
                        const isAnistiada = Boolean(inf.anistiado);
                        const perc = Number(inf.percentualGlosa) || 0;
                        const badgePerc = isAnistiada 
                            ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-container-high text-on-surface-variant line-through">-${perc}% (Anistiada)</span>`
                            : `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">-${perc}% TR</span>`;

                        return `
                        <div class="p-2.5 rounded-xl bg-surface-container-lowest border ${isAnistiada ? 'border-outline-variant opacity-75' : 'border-amber-200 shadow-2xs'} space-y-1.5 text-xs min-w-0">
                            <div class="flex flex-wrap items-start sm:items-center justify-between gap-2">
                                <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                                    <span class="font-bold text-on-surface text-[11.5px] min-w-0 break-words">${inf.nome || 'Regra TR'}</span>
                                    <span class="text-[9.5px] px-1.5 py-0.2 rounded font-extrabold uppercase tracking-wide bg-secondary-fixed text-on-secondary-fixed-variant border border-secondary/30 shrink-0">Automática TR</span>
                                    ${inf.artigoTR ? `<span class="text-[10px] text-on-surface-variant font-medium">(${inf.artigoTR})</span>` : ''}
                                </div>
                                <div class="shrink-0">${badgePerc}</div>
                            </div>

                            <div class="text-[11px] text-on-surface-variant leading-relaxed bg-surface-container-low/60 p-2 rounded-lg border border-outline-variant/40 min-w-0 break-words">
                                <div><b>Detalhamento:</b> ${inf.detalhe || 'Infração identificada pelas regras do contrato.'}</div>
                                ${isAnistiada && inf.justificativa ? `<div class="text-emerald-800 mt-1"><b>Justificativa da Anistia:</b> ${inf.justificativa}</div>` : ''}
                            </div>

                            <div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-on-surface-variant border-t border-outline-variant/40">
                                <span class="min-w-0 break-words">⚙️ <b>Avaliado automaticamente pelo sistema com base no TR</b></span>
                                ${(isAdminUser && !item.travadaPagamento) ? `
                                <div class="flex flex-wrap items-center gap-1.5">
                                    ${!isAnistiada ? `
                                        <button type="button" onclick="window.osController.alternarAnistiaGlosaAutomatica('${item.protocolo || item.id}', '${inf.regraId}', true, ${perc})" class="px-2.5 py-1 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded font-semibold text-emerald-700 hover:bg-emerald-50 border border-emerald-300 transition-colors cursor-pointer" title="Relevar/Anistiar glosa automática no cálculo de medição">
                                            Anistiar
                                        </button>
                                    ` : `
                                        <button type="button" onclick="window.osController.alternarAnistiaGlosaAutomatica('${item.protocolo || item.id}', '${inf.regraId}', false, ${perc})" class="px-2.5 py-1 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded font-semibold text-amber-700 hover:bg-amber-50 border border-amber-300 transition-colors cursor-pointer" title="Reativar desconto da glosa automática">
                                            Reativar Glosa
                                        </button>
                                    `}
                                </div>
                                ` : ((!isAnistiada && !item.travadaPagamento && window.prorrogacoesController) ? `
                                <div class="flex flex-wrap items-center gap-1.5">
                                    ${window.prorrogacoesController.renderBotaoReavaliacao(item.protocolo || item.id, { alvo: 'glosa_automatica', regra_id: inf.regraId, nome: inf.nome || 'Regra TR', percentual: perc }, inf.detalhe || '')}
                                </div>
                                ` : '')}
                            </div>
                        </div>
                        `;
                    }).join('')}

                    <!-- 2. Glosas Administrativas / Manuais -->
                    ${glosasManuais.map((g, gIdx) => {
                        const isAnistiada = Boolean(g.anistiado);
                        const perc = Number(g.percentual) || 0;
                        const badgePerc = isAnistiada 
                            ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-container-high text-on-surface-variant line-through">-${perc}% (Anistiada)</span>`
                            : `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">-${perc}% Glosa</span>`;

                        const dtStr = g.data_aplicacao ? new Date(g.data_aplicacao).toLocaleString('pt-BR') : '';

                        return `
                        <div class="p-2.5 rounded-xl bg-surface-container-lowest border ${isAnistiada ? 'border-outline-variant opacity-75' : 'border-rose-200 shadow-2xs'} space-y-1.5 text-xs min-w-0">
                            <div class="flex flex-wrap items-start sm:items-center justify-between gap-2">
                                <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                                    <span class="font-bold text-on-surface text-[11.5px] min-w-0 break-words">${g.nome || g.regra || 'Glosa Administrativa'}</span>
                                    <span class="text-[9.5px] px-1.5 py-0.2 rounded font-extrabold uppercase tracking-wide bg-purple-100 text-purple-800 border border-purple-200 shrink-0">Manual</span>
                                    ${g.artigoTR ? `<span class="text-[10px] text-on-surface-variant font-medium">(${g.artigoTR})</span>` : ''}
                                </div>
                                <div class="shrink-0">${badgePerc}</div>
                            </div>

                            <div class="text-[11px] text-on-surface-variant leading-relaxed bg-surface-container-low/60 p-2 rounded-lg border border-outline-variant/40 min-w-0 break-words">
                                <div><b>Motivo:</b> ${g.motivo || 'Motivo não informado.'}</div>
                                ${isAnistiada && g.justificativa_anistia ? `<div class="text-emerald-800 mt-1"><b>Justificativa da Anistia:</b> ${g.justificativa_anistia}</div>` : ''}
                            </div>

                            <div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-on-surface-variant border-t border-outline-variant/40">
                                <span class="min-w-0 break-words">👤 <b>Aplicado por:</b> ${g.aplicado_por || 'Administrador'} ${dtStr ? `• ${dtStr}` : ''}</span>
                                ${(isAdminUser && !item.travadaPagamento) ? `
                                <div class="flex flex-wrap items-center gap-1.5">
                                    ${!isAnistiada ? `
                                        <button type="button" onclick="window.osController.alternarAnistiaGlosa('${item.protocolo || item.id}', ${gIdx}, true)" class="px-2.5 py-1 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded font-semibold text-emerald-700 hover:bg-emerald-50 border border-emerald-300 transition-colors cursor-pointer" title="Relevar/Anistiar glosa no cálculo de medição">
                                            Anistiar
                                        </button>
                                    ` : `
                                        <button type="button" onclick="window.osController.alternarAnistiaGlosa('${item.protocolo || item.id}', ${gIdx}, false)" class="px-2.5 py-1 sm:px-2 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded font-semibold text-amber-700 hover:bg-amber-50 border border-amber-300 transition-colors cursor-pointer" title="Reativar desconto da glosa">
                                            Reativar Glosa
                                        </button>
                                    `}
                                    <button type="button" onclick="window.osController.removerGlosaOS('${item.protocolo || item.id}', ${gIdx})" class="px-2.5 py-1 sm:px-1.5 sm:py-0.5 min-h-[40px] sm:min-h-0 rounded font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 transition-colors cursor-pointer" title="Excluir esta glosa">
                                        <span class="material-symbols-outlined text-[13px] align-middle">delete</span>
                                    </button>
                                </div>
                                ` : ((!isAnistiada && !item.travadaPagamento && window.prorrogacoesController) ? `
                                <div class="flex flex-wrap items-center gap-1.5">
                                    ${window.prorrogacoesController.renderBotaoReavaliacao(item.protocolo || item.id, { alvo: 'glosa_manual', glosa_index: gIdx, nome: g.nome || g.regra || 'Glosa Administrativa', percentual: perc, data_aplicacao: g.data_aplicacao || '' }, g.motivo || '')}
                                </div>
                                ` : '')}
                            </div>
                        </div>
                        `;
                    }).join('')}
                </div>
            </div>
            `;
        })() : ''}

        <!-- Seção 5: Linha do Tempo de Auditoria & Logs -->
        <div id="containerHistoricoLogsModal" class="hidden p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-2 min-w-0">
            <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex flex-wrap items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 text-indigo-700 font-bold">
                    <span class="material-symbols-outlined text-[18px]">history</span>
                    <span>Histórico do protocolo</span>
                </span>
                <button type="button" onclick="(window.abrirModalAdicionarObservacao ? window.abrirModalAdicionarObservacao('${item.protocolo || item.id}') : window.osController.abrirModalAdicionarObservacao('${item.protocolo || item.id}'))" class="inline-flex items-center gap-1 px-3 py-1.5 sm:px-2.5 sm:py-1 min-h-[40px] sm:min-h-0 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-600 active:scale-95 text-white transition-all shadow-2xs cursor-pointer">
                    <span class="material-symbols-outlined text-[14px]">add_comment</span>
                    <span>+ Nova Observação</span>
                </button>
            </div>
            <div id="detalheModalLogsList" class="space-y-2">
                <div class="flex items-center gap-2 py-3 text-on-surface-variant text-[11px] italic">
                    <span class="material-symbols-outlined text-[16px] animate-spin">sync</span>
                    <span>Buscando histórico de alterações do protocolo...</span>
                </div>
            </div>
        </div>
        `;
    }

    /**
     * Abre o modal interativo para alteração da lista de materiais da OS por Administrador no Painel
     * Organizado por Fechamento, integrado ao catálogo Supabase (materiais_contrato), 
     * com autocompletar e atualização em tempo real dos cards e tabelas.
     */
    async abrirModalEdicaoMateriais(protocoloOrId) {
        if (window.osController && typeof window.osController.abrirModalEdicaoMateriais === 'function' && (!this.chamadosList || this.chamadosList.length === 0)) {
            return await window.osController.abrirModalEdicaoMateriais(protocoloOrId);
        }
        const item = (this.chamadosList || window.chamadosListCache || []).find(o => 
            String(o.protocolo || '').toUpperCase() === String(protocoloOrId || '').toUpperCase() || 
            String(o.id || '') === String(protocoloOrId)
        );

        if (!item) {
            window.showAlertModal('Ordem de serviço não encontrada para edição de materiais.');
            return;
        }

        // Validação de Perfil Administrativo / Manutentor
        let isAuthorized = false;
        try {
            if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
                const r = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
                if (r === 'admin' || r === 'manutentor') isAuthorized = true;
            }
            if (!isAuthorized && window.usuarioLogadoSupabase) {
                const r = String(window.usuarioLogadoSupabase.role || window.usuarioLogadoSupabase.cargo || '').toLowerCase();
                if (r.includes('admin') || r.includes('gestor') || r.includes('supervisor') || r.includes('manutencao') || r.includes('manutentor') || r.includes('tecnico')) isAuthorized = true;
            }
            if (!isAuthorized) {
                const r = String(localStorage.getItem('user_role') || '').toLowerCase();
                if (r.includes('admin') || r.includes('manutentor')) {
                    isAuthorized = true;
                }
            }
            if (!isAuthorized && (window.isManutentorView || (document.body && document.body.classList.contains('manutentor-view')) || window.location.href.toLowerCase().includes('manutentor'))) {
                isAuthorized = true;
            }
        } catch(e) {}

        if (!isAuthorized) {
            window.showAlertModal('Acesso restrito: Apenas administradores e manutentores podem editar a lista de materiais.');
            return;
        }

        // 1. Carrega catálogo oficial de materiais do Supabase (materiais_contrato)
        const catalogList = await (async () => {
            if (window.opcoesMateriaisContrato && window.opcoesMateriaisContrato.length > 0) {
                return window.opcoesMateriaisContrato;
            }
            const cache = localStorage.getItem('os_cached_materiais');
            if (cache) {
                try {
                    const parsed = JSON.parse(cache);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        window.opcoesMateriaisContrato = parsed;
                        return parsed;
                    }
                } catch(e) {}
            }
            try {
                const client = window.supabaseClient || (typeof window.obterSupabaseClient === 'function' ? window.obterSupabaseClient() : null);
                if (client) {
                    const { data } = await client.from('materiais_contrato').select('*');
                    if (data && Array.isArray(data) && data.length > 0) {
                        window.opcoesMateriaisContrato = data.map(row => {
                            if (typeof row === 'string') return row;
                            var marca = (row["Marca"] || row.marca || row.fabricante || "").trim();
                            var desc = (row["Material/Serviço"] || row["Material"] || row.descricao || row.nome || "").trim();
                            var unidade = (row["Unidade de Medida"] || row["Unidade"] || row.unidade || "").trim();
                            var valFinal = (marca && desc && !desc.toLowerCase().startsWith(marca.toLowerCase())) ? `${marca} - ${desc}` : (desc || JSON.stringify(row));
                            if (unidade && !valFinal.includes('(')) valFinal += ` (${unidade})`;
                            return valFinal.trim();
                        }).filter(Boolean).sort();
                        localStorage.setItem('os_cached_materiais', JSON.stringify(window.opcoesMateriaisContrato));
                        return window.opcoesMateriaisContrato;
                    }
                }
            } catch(e) {
                console.warn('⚠️ [OSController] Erro ao carregar materiais_contrato:', e);
            }
            return null;
        })();

        if (!catalogList || !Array.isArray(catalogList) || catalogList.length === 0) {
            window.showAlertModal('⚠️ Conexão indisponível ou catálogo de materiais do Supabase (materiais_contrato) inacessível.\n\nPor razões de segurança e consistência dos dados, a edição de materiais exige conexão com o banco de dados.');
            return;
        }

        // Identifica se a OS é de Praça Pública
        const isPracaOS = Boolean(
            item.isPraca ||
            (item.protocolo && String(item.protocolo).trim().toUpperCase().startsWith('P'))
        );

        // Monta o estado dos Fechamentos / Sessões (ou Geral se não houver registros)
        const sessoesList = (isPracaOS && item.sessoesList && item.sessoesList.length > 0) ? item.sessoesList : null;
        const fechamentosList = !sessoesList ? (item.fechamentosList || []) : [];
        let fechamentosState = [];

        if (sessoesList && sessoesList.length > 0) {
            fechamentosState = sessoesList.map((s, idx) => {
                const mats = window.ChamadoModel ? window.ChamadoModel.parseMaterialsList(s.materiais) : (Array.isArray(s.materiais) ? s.materiais : (s.materiais ? [s.materiais] : []));
                const dataStr = s.inicioStr ? `${s.inicioStr} até ${s.fimStr || '...'}` : '';
                return {
                    id: null,
                    isSessao: true,
                    numero: s.numero || (idx + 1),
                    operador: s.tecnico || item.operadorFinalizacao || item.operador || 'Técnico da Equipe',
                    dataStr: dataStr,
                    desconsiderada: Boolean(s.desconsiderada),
                    materiais: [...mats]
                };
            });
        } else if (fechamentosList.length > 0) {
            fechamentosState = fechamentosList.map((f, idx) => {
                const mats = window.ChamadoModel ? window.ChamadoModel.parseMaterialsList(f.materiais) : (Array.isArray(f.materiais) ? f.materiais : [f.materiais]);
                const dataStr = f.data_fechamento ? new Date(f.data_fechamento).toLocaleString('pt-BR') : (f.dataFechamentoStr || '');
                return {
                    id: f.id,
                    isSessao: false,
                    numero: f.numero || f.numero_fechamento || (idx + 1),
                    operador: f.operador || 'Técnico Responsável',
                    dataStr: dataStr,
                    desconsiderada: Boolean(f.desconsiderado),
                    materiais: [...mats]
                };
            });
        } else {
            const mats = window.ChamadoModel ? window.ChamadoModel.parseMaterialsList(item.materialUtilizado) : [];
            fechamentosState = [{
                id: null,
                isSessao: isPracaOS,
                numero: 1,
                operador: item.operador || 'Abertura / Geral',
                dataStr: item.dataConclusaoStr || 'Atendimento Geral',
                desconsiderada: false,
                materiais: [...mats]
            }];
        }

        // Remove modal existente se houver
        let modalEl = document.getElementById('modalEditarMateriaisAdmin');
        if (modalEl) modalEl.remove();

        // Cria o elemento modal com z-index elevado
        modalEl = document.createElement('div');
        modalEl.id = 'modalEditarMateriaisAdmin';
        modalEl.className = 'fixed inset-0 z-[70000] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-md transition-opacity';

        // Renderiza o corpo do modal
        const renderModalContent = () => {
            modalEl.innerHTML = `
            <div class="bg-surface-container-lowest border border-outline-variant text-on-surface rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh] animate-fade-in-up">
                <!-- Header -->
                <div class="px-3.5 py-3 sm:px-5 sm:py-4 border-b border-outline-variant/60 bg-surface-container-low flex justify-between items-center gap-2 flex-shrink-0">
                    <div class="flex items-center gap-2.5 sm:gap-3 min-w-0">
                        <div class="p-2 rounded-xl bg-secondary-fixed text-secondary flex items-center justify-center shrink-0">
                            <span class="material-symbols-outlined text-[22px]">inventory_2</span>
                        </div>
                        <div class="min-w-0">
                            <h3 class="font-bold text-base text-on-surface">Editar Materiais da OS</h3>
                            <p class="text-xs text-on-surface-variant font-medium break-words">Protocolo: <span class="text-secondary font-bold">#${item.protocolo || item.id}</span> ${isPracaOS ? '<span class="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-warning-container text-on-warning-container border border-warning/30">Praça Pública</span>' : ''}</p>
                        </div>
                    </div>
                    <button type="button" onclick="document.getElementById('modalEditarMateriaisAdmin').remove()" class="p-1.5 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 flex items-center justify-center text-on-surface-variant/70 hover:text-on-surface hover:bg-surface-container-high/60 rounded-lg transition-colors cursor-pointer shrink-0">
                        <span class="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                <!-- Body (Scrollable) -->
                <div class="p-3.5 sm:p-5 space-y-4 sm:space-y-5 overflow-y-auto custom-scrollbar flex-1">
                    ${fechamentosState.map((fState, fIdx) => `
                    <div class="bg-surface-container-lowest border ${fState.desconsiderada ? 'border-dashed border-error/40 bg-error-container/20' : 'border-outline-variant'} rounded-2xl p-3 sm:p-4 space-y-3.5 shadow-2xs min-w-0">
                        <div class="flex items-center justify-between border-b ${fState.desconsiderada ? 'border-error/25' : 'border-outline-variant/40'} pb-2 flex-wrap gap-2">
                            <div class="flex items-center gap-2 font-bold text-on-surface text-xs sm:text-sm">
                                <span class="material-symbols-outlined text-[18px] ${fState.desconsiderada ? 'text-error' : 'text-warning'}">${fState.desconsiderada ? 'block' : 'task_alt'}</span>
                                <span>${fState.isSessao ? `Sessão de Trabalho #${fState.numero}` : (fechamentosList.length > 0 ? `Fechamento #${fState.numero}` : 'Materiais Utilizados da OS')}</span>
                                ${fState.desconsiderada ? '<span class="text-[10px] px-2 py-0.5 rounded-md bg-error-container text-on-error-container border border-error/25 font-bold">DESCONSIDERADA</span>' : ''}
                            </div>
                            <span class="text-[10.5px] font-medium text-on-surface-variant bg-surface-container-low px-2.5 py-0.5 rounded-full border border-outline-variant max-w-full break-words">
                                👤 ${fState.operador} ${fState.dataStr ? `• 📅 ${fState.dataStr}` : ''}
                            </span>
                        </div>

                        <!-- Formulário de Adição com Autocompletar -->
                        <div class="flex flex-col sm:flex-row gap-2.5 items-end pt-1">
                            <div class="flex-1 w-full relative custom-combobox">
                                <label for="inputMat_${fIdx}" class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                                    Material do Catálogo Supabase
                                </label>
                                <input type="text" 
                                       id="inputMat_${fIdx}" 
                                       placeholder="Buscar material no catálogo..." 
                                       autocomplete="off"
                                       oninput="window.filtrarMateriaisAdmin(${fIdx})"
                                       onclick="window.mostrarMateriaisAdmin(${fIdx})"
                                       onfocus="window.mostrarMateriaisAdmin(${fIdx})"
                                       class="w-full bg-surface-container-low border border-outline-variant focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary focus:border-transparent rounded-lg px-3 py-2 text-xs font-medium text-on-surface transition-all" />
                                
                                <!-- Dropdown Autocompletar -->
                                <div id="dropdownMat_${fIdx}" class="hidden max-h-48 overflow-y-auto bg-surface-container-lowest border border-outline-variant rounded-xl shadow-2xl absolute z-50 left-0 right-0 top-full mt-1 border-t border-secondary/20 divide-y divide-outline-variant/40"></div>
                            </div>

                            <div class="w-full sm:w-24">
                                <label for="inputQtd_${fIdx}" class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">Qtd</label>
                                <input type="number" 
                                       id="inputQtd_${fIdx}" 
                                       min="0.1" 
                                       step="0.1" 
                                       value="1" 
                                       class="w-full bg-surface-container-low border border-outline-variant focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary focus:border-transparent rounded-lg px-3 py-2 text-xs font-bold text-on-surface transition-all text-center" />
                            </div>

                            <button type="button" 
                                    onclick="window.adicionarMaterialModalAdmin(${fIdx})" 
                                    class="w-full sm:w-auto px-4 py-2 min-h-[40px] sm:min-h-0 bg-success hover:opacity-90 active:scale-95 text-on-success font-bold text-xs rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                                <span class="material-symbols-outlined text-[16px]">add</span>
                                <span>Adicionar</span>
                            </button>
                        </div>

                        <!-- Tabela de Materiais Adicionados -->
                        <div class="overflow-x-auto border border-outline-variant rounded-xl mt-2">
                            <table class="w-full text-left text-xs">
                                <thead class="bg-surface-container-low text-on-surface-variant font-semibold uppercase border-b border-outline-variant">
                                    <tr>
                                        <th class="py-2 px-3 w-16 text-center">Qtd</th>
                                        <th class="py-2 px-3">Material / Item</th>
                                        <th class="py-2 px-3 w-16 text-center">Ação</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-outline-variant/40 bg-surface-container-lowest">
                                    ${fState.materiais.length > 0 ? fState.materiais.map((matItem, mIdx) => {
                                        let displayQtd = '1';
                                        let displayNome = '';
                                        if (typeof matItem === 'string') {
                                            displayNome = matItem;
                                            const matchQtd = matItem.match(/\(x?(\d+(\.\d+)?)\)$/i);
                                            if (matchQtd) {
                                                displayQtd = matchQtd[1];
                                                displayNome = matItem.replace(/\(x?\d+(\.\d+)?\)$/i, '').trim();
                                            }
                                        } else if (matItem && typeof matItem === 'object') {
                                            displayNome = String(matItem.nome || matItem.descricao || matItem.material || '').trim();
                                            displayQtd = String(matItem.qtd || matItem.quantidade || 1);
                                        } else if (matItem !== null && matItem !== undefined) {
                                            displayNome = String(matItem).trim();
                                        }

                                        return `
                                        <tr class="hover:bg-surface-container-low/80 transition-colors">
                                            <td class="py-2 px-3 font-bold text-on-surface text-center">
                                                <span class="px-2 py-0.5 rounded-md bg-secondary-fixed/50 text-on-secondary-fixed-variant border border-secondary/30 text-[11px] font-bold inline-block">${displayQtd}</span>
                                            </td>
                                            <td class="py-2 px-3 font-medium text-on-surface text-[11.5px]">${displayNome}</td>
                                            <td class="py-2 px-3 text-center">
                                                <button type="button" 
                                                        onclick="window.removerMaterialModalAdmin(${fIdx}, ${mIdx})" 
                                                        class="p-1 text-error hover:text-on-error-container hover:bg-error-container/50 rounded-lg transition-colors cursor-pointer" 
                                                        title="Remover Material">
                                                    <span class="material-symbols-outlined text-[18px]">delete</span>
                                                </button>
                                            </td>
                                        </tr>
                                        `;
                                    }).join('') : `
                                        <tr>
                                            <td colspan="3" class="py-4 px-4 text-center text-on-surface-variant/70 font-medium italic text-[11px]">
                                                ${fState.isSessao ? 'Nenhum material cadastrado para esta sessão.' : 'Nenhum material cadastrado para este fechamento.'}
                                            </td>
                                        </tr>
                                    `}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    `).join('')}

                </div>

                <!-- Footer -->
                <div class="px-3.5 py-3 sm:px-5 sm:py-3.5 border-t border-outline-variant/60 bg-surface-container-low flex flex-wrap justify-end items-center gap-2 sm:gap-3 flex-shrink-0">
                    <button type="button" onclick="document.getElementById('modalEditarMateriaisAdmin').remove()" class="px-4 py-2 min-h-[40px] sm:min-h-0 text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/60 rounded-xl transition-colors cursor-pointer">
                        Cancelar
                    </button>
                    <button type="button" id="btnSalvarMateriaisAdmin" onclick="window.salvarMateriaisAdmin('${item.protocolo || item.id}')" class="px-5 py-2 min-h-[40px] sm:min-h-0 text-xs font-bold text-on-secondary bg-secondary hover:bg-secondary-container active:scale-95 transition-all rounded-xl shadow-md cursor-pointer flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-[16px]">save</span>
                        <span>Salvar Materiais</span>
                    </button>
                </div>
            </div>
            `;
        };

        // Handlers globais dinâmicos para a sessão atual do modal
        window.mostrarMateriaisAdmin = (fIdx) => {
            const inp = document.getElementById(`inputMat_${fIdx}`);
            const val = inp ? inp.value.trim() : '';
            window.filtrarMateriaisAdmin(fIdx, val);
        };

        window.filtrarMateriaisAdmin = (fIdx, forcedVal) => {
            const inp = document.getElementById(`inputMat_${fIdx}`);
            const drop = document.getElementById(`dropdownMat_${fIdx}`);
            if (!inp || !drop) return;

            inp.classList.remove('border-error', 'bg-error-container/50', 'text-on-error-container', 'ring-2', 'ring-error');
            inp.classList.add('border-outline-variant', 'bg-surface-container-low');

            const val = (forcedVal !== undefined ? forcedVal : inp.value).trim().toLowerCase();
            const catalog = window.opcoesMateriaisContrato || [];

            const filtered = val 
                ? catalog.filter(m => m.toLowerCase().includes(val))
                : catalog;

            if (filtered.length === 0) {
                drop.innerHTML = `<div class="p-3 text-xs text-error font-semibold italic text-center">Nenhum material correspondente no catálogo.</div>`;
                drop.style.display = 'block';
                return;
            }

            drop.innerHTML = filtered.slice(0, 60).map(mat => {
                let htmlContent = mat;
                const matchUnidade = mat.match(/\s*\(([^)]+)\)$/);
                let unidadeHTML = "";
                let baseStr = mat;
                if (matchUnidade) {
                    unidadeHTML = ` <b class="font-bold text-secondary">(${matchUnidade[1]})</b>`;
                    baseStr = mat.replace(/\s*\(([^)]+)\)$/, '');
                }
                const partes = baseStr.split(" - ");
                if (partes.length >= 2) {
                    htmlContent = `<b class="font-bold text-on-surface">${partes[0].trim()}</b> - ${partes.slice(1).join(" - ").trim()}${unidadeHTML}`;
                } else {
                    htmlContent = baseStr + unidadeHTML;
                }

                return `<div class="px-3.5 py-2 text-xs text-on-surface hover:bg-secondary-fixed/50 hover:text-secondary cursor-pointer transition-colors" onclick="window.selecionarMaterialDropdownAdmin(${fIdx}, '${mat.replace(/'/g, "\\'")}')">${htmlContent}</div>`;
            }).join('');

            drop.style.display = 'block';
        };

        window.selecionarMaterialDropdownAdmin = (fIdx, matNome) => {
            const inp = document.getElementById(`inputMat_${fIdx}`);
            const drop = document.getElementById(`dropdownMat_${fIdx}`);
            if (inp) {
                inp.value = matNome;
                inp.classList.remove('border-error', 'bg-error-container/50', 'text-on-error-container', 'ring-2', 'ring-error');
                inp.classList.add('border-outline-variant', 'bg-surface-container-low');
            }
            if (drop) drop.style.display = 'none';
        };

        window.selecionarPresetModalAdmin = (fIdx, matNome) => {
            window.selecionarMaterialDropdownAdmin(fIdx, matNome);
        };

        window.adicionarMaterialModalAdmin = (fIdx) => {
            const inpMat = document.getElementById(`inputMat_${fIdx}`);
            const inpQtd = document.getElementById(`inputQtd_${fIdx}`);
            if (!inpMat) return;

            const rawVal = inpMat.value.trim();
            const qtd = inpQtd ? parseFloat(inpQtd.value) || 1 : 1;

            if (!rawVal) {
                inpMat.classList.add('border-error', 'bg-error-container/50', 'text-on-error-container', 'ring-2', 'ring-error');
                inpMat.focus();
                window.mostrarMateriaisAdmin(fIdx);
                return;
            }

            // Trava estrita contra o catálogo do Supabase
            const catalog = window.opcoesMateriaisContrato || [];
            const matchedCatalogItem = catalog.find(c => c.trim().toLowerCase() === rawVal.toLowerCase());

            if (!matchedCatalogItem) {
                inpMat.classList.add('border-error', 'bg-error-container/50', 'text-on-error-container', 'ring-2', 'ring-error');
                inpMat.focus();
                window.mostrarMateriaisAdmin(fIdx);
                return;
            }

            const itemFormatted = (qtd > 1 || qtd < 1) ? `${matchedCatalogItem} (x${qtd})` : matchedCatalogItem;
            fechamentosState[fIdx].materiais.push(itemFormatted);

            renderModalContent();
        };

        window.removerMaterialModalAdmin = (fIdx, mIdx) => {
            if (fechamentosState[fIdx] && fechamentosState[fIdx].materiais) {
                fechamentosState[fIdx].materiais.splice(mIdx, 1);
                renderModalContent();
            }
        };

        // Event listener para fechar dropdowns ao clicar fora
        const fecharDropdownsOnClickOutside = (e) => {
            if (!e.target.closest('.custom-combobox')) {
                fechamentosState.forEach((_, fIdx) => {
                    const drop = document.getElementById(`dropdownMat_${fIdx}`);
                    if (drop) drop.style.display = 'none';
                });
            }
        };
        document.removeEventListener('click', fecharDropdownsOnClickOutside);
        document.addEventListener('click', fecharDropdownsOnClickOutside);

        window.salvarMateriaisAdmin = async (prot) => {
            const btn = document.getElementById('btnSalvarMateriaisAdmin');
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = `<span class="material-symbols-outlined text-[16px] animate-spin">progress_activity</span><span>Salvando no banco...</span>`;
            }

            try {
                let todosMateriaisConsolidados = [];
                let sessoesAtualizadas = null;

                if (isPracaOS) {
                    // Para praças: prepara o array completo de historico_sessoes
                    const rawSess = item.historico_sessoes || item.historicoSessoes || (item.rawRow && item.rawRow.historico_sessoes);
                    let baseSessList = [];
                    if (rawSess) {
                        baseSessList = typeof rawSess === 'string' ? JSON.parse(rawSess || '[]') : JSON.parse(JSON.stringify(rawSess));
                    } else if (item.sessoesList && Array.isArray(item.sessoesList)) {
                        baseSessList = JSON.parse(JSON.stringify(item.sessoesList));
                    }

                    if (baseSessList && baseSessList.length > 0) {
                        fechamentosState.forEach(fState => {
                            const sIdx = baseSessList.findIndex(s => Number(s.numero) === Number(fState.numero));
                            if (sIdx >= 0) {
                                baseSessList[sIdx].materiais = [...fState.materiais];
                            } else if (baseSessList.length === 1) {
                                baseSessList[0].materiais = [...fState.materiais];
                            }
                        });
                        sessoesAtualizadas = baseSessList;
                    }

                    fechamentosState.forEach(fState => {
                        todosMateriaisConsolidados = todosMateriaisConsolidados.concat(fState.materiais);
                    });

                    // Chama updateMaterial sincronizando historico_sessoes
                    await this.service.updateMaterial(prot, todosMateriaisConsolidados, null, null, sessoesAtualizadas, 'Painel');
                } else {
                    for (const fState of fechamentosState) {
                        await this.service.updateMaterial(prot, fState.materiais, fState.id, fState.numero, null, 'Painel');
                        todosMateriaisConsolidados = todosMateriaisConsolidados.concat(fState.materiais);
                    }
                }

                // Armazena JSON array para evitar que vírgulas no nome do material quebrem o item
                const matConsolidadoStr = JSON.stringify(todosMateriaisConsolidados);

                // Função auxiliar para atualizar as referências do item nos objetos em memória
                const updateItemRef = (targetObj) => {
                    if (!targetObj) return;
                    targetObj.materialUtilizado = matConsolidadoStr;
                    targetObj.material_utilizado = matConsolidadoStr;
                    if (targetObj.rawRow) {
                        targetObj.rawRow.materiais = matConsolidadoStr;
                        targetObj.rawRow.material_utilizado = matConsolidadoStr;
                    }

                    // Se não for instância de ChamadoModel com getter, atribui com segurança
                    try {
                        const desc = Object.getOwnPropertyDescriptor(targetObj, 'materiais') || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(targetObj) || {}, 'materiais');
                        if (!desc || desc.set) {
                            targetObj.materiais = matConsolidadoStr;
                        }
                    } catch (eMat) {}

                    // Atualiza fechamentos_os bruto e fechamentosRaw
                    if (!isPracaOS) {
                        if (targetObj.fechamentosRaw && Array.isArray(targetObj.fechamentosRaw)) {
                            fechamentosState.forEach((fState, idx) => {
                                if (targetObj.fechamentosRaw[idx]) {
                                    targetObj.fechamentosRaw[idx].materiais = [...fState.materiais];
                                }
                            });
                        }

                        fechamentosState.forEach((fState, idx) => {
                            if (targetObj.fechamentos_os && targetObj.fechamentos_os[idx]) {
                                targetObj.fechamentos_os[idx].materiais = [...fState.materiais];
                            }
                        });
                    }

                    // Atualiza também historico_sessoes em memória para praças
                    if (isPracaOS) {
                        const listToApply = sessoesAtualizadas ? JSON.parse(JSON.stringify(sessoesAtualizadas)) : null;
                        if (listToApply) {
                            targetObj.historico_sessoes = listToApply;
                            targetObj.historicoSessoes = listToApply;
                            if (targetObj.rawRow) targetObj.rawRow.historico_sessoes = listToApply;
                        } else {
                            const rawSess = targetObj.historico_sessoes || targetObj.historicoSessoes || (targetObj.rawRow && targetObj.rawRow.historico_sessoes);
                            if (rawSess) {
                                let sessList = rawSess;
                                if (typeof sessList === 'string') {
                                    try { sessList = JSON.parse(sessList); } catch(e) {}
                                }
                                if (Array.isArray(sessList) && sessList.length > 0) {
                                    fechamentosState.forEach((fState) => {
                                        const targetIdx = sessList.findIndex(s => Number(s.numero) === Number(fState.numero));
                                        if (targetIdx >= 0) {
                                            sessList[targetIdx].materiais = [...fState.materiais];
                                        } else if (sessList.length === 1) {
                                            sessList[0].materiais = [...fState.materiais];
                                        }
                                    });
                                    targetObj.historico_sessoes = sessList;
                                    targetObj.historicoSessoes = sessList;
                                    if (targetObj.rawRow) targetObj.rawRow.historico_sessoes = sessList;
                                }
                            }
                        }
                    }
                };

                updateItemRef(item);

                // Atualiza o item em todas as listas de cache ativas (Painel + Auditoria)
                [this.chamadosList, this.concludedList, this.pracaServicesList, this.viariaConcludedList, this.emergenciaServicesList, this.auditDivergentList, window.chamadosListCache, window.dadosOSsAbertasCache].forEach(arr => {
                    if (Array.isArray(arr)) {
                        arr.filter(o => o && (String(o.protocolo || "").toUpperCase() === String(prot).toUpperCase() || String(o.id || "") === String(prot)))
                           .forEach(o => updateItemRef(o));
                    }
                });

                // Invalida cache de sessão do repositório para evitar que F5 traga estado desatualizado
                try {
                    if (window.ChamadosRepository && typeof window.ChamadosRepository.clearCache === 'function') {
                        window.ChamadosRepository.clearCache();
                    }
                    sessionStorage.removeItem('chamados_repo_cache_v2');
                    sessionStorage.removeItem('chamados_repo_meta_v2');
                    sessionStorage.removeItem('chamados_repo_cache_v1');
                } catch(eCache) {}

                if (Array.isArray(this.concludedList)) {
                    this.auditDivergentList = this.concludedList.filter(o => o && this.isItemDivergent(o));
                }

                document.removeEventListener('click', fecharDropdownsOnClickOutside);

                const mEdit = document.getElementById('modalEditarMateriaisAdmin');
                if (mEdit) mEdit.remove();

                // Sempre reativa a necessidade de auditoria ao editar materiais (tanto Admin quanto Manutentor)
                const shouldReativarAuditoria = Boolean(
                    item && (
                        item.normalizedStatus === 'concluida' ||
                        item.normalizedStatus === 'rejeitada' ||
                        item.isAuditoriaConcluida ||
                        String(item.statusAuditoria || '').toLowerCase().includes('conclu')
                    )
                );
                let auditoriaRevertida = false;
                if (shouldReativarAuditoria) {
                    try {
                        const targetId = (item && item.protocolo) ? item.protocolo : ((item && item.id) ? item.id : prot);
                        if (this.service && typeof this.service.changeAuditoriaStatus === 'function') {
                            await this.service.changeAuditoriaStatus(targetId, 'Pendente');
                        }

                        const updateAuditoriaRef = (targetObj) => {
                            if (!targetObj) return;
                            targetObj.statusAuditoria = 'Pendente';
                            targetObj.dataConclusaoAuditoria = null;
                            if (targetObj.rawRow) {
                                targetObj.rawRow.status_auditoria = 'Pendente';
                                targetObj.rawRow.data_conclusao_auditoria = null;
                            }
                        };

                        updateAuditoriaRef(item);
                        [this.chamadosList, window.chamadosListCache, window.dadosOSsAbertasCache].forEach(arr => {
                            if (Array.isArray(arr)) {
                                arr.filter(o => o && (String(o.protocolo || "").toUpperCase() === String(prot).toUpperCase() || String(o.id || "") === String(prot)))
                                   .forEach(o => updateAuditoriaRef(o));
                            }
                        });
                        auditoriaRevertida = true;
                    } catch (eAudit) {
                        console.warn('⚠️ [OSController] Erro ao reverter status de auditoria após alteração de material por manutentor:', eAudit);
                    }
                }

                // Re-renderiza o conteúdo do modal de detalhes da OS em tempo real
                const container = document.getElementById('detalheModalConteudo');
                if (container) {
                    container.innerHTML = this.buildDetalhesOSModalHtml(item);
                }

                // Recarrega o histórico de logs no modal com um pequeno delay para propagação no banco
                setTimeout(async () => {
                    await this.carregarLogsNoModal(prot);
                }, 200);

                if (typeof this.renderTable === 'function') this.renderTable();
                if (typeof this.renderOSTable === 'function') this.renderOSTable();

                const mensagemSucesso = auditoriaRevertida
                    ? `Materiais da OS <strong class="text-indigo-600 font-bold">#${prot}</strong> salvos com sucesso! Como a alteração foi realizada pelo perfil manutentor, a auditoria retornou para o status <strong>Pendente</strong>.`
                    : `Materiais da OS <strong class="text-indigo-600 font-bold">#${prot}</strong> salvos e auditados com sucesso!`;

                this.exibirModalSucessoHTML(
                    'Materiais Salvos',
                    mensagemSucesso
                );
            } catch(err) {
                console.error('Erro ao salvar materiais:', err);
                this.exibirModalErroHTML(
                    'Erro ao Salvar',
                    'Ocorreu uma falha ao salvar a lista de materiais no Supabase. Tente novamente.'
                );
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = `<span class="material-symbols-outlined text-[16px]">save</span><span>Salvar Materiais</span>`;
                }
            }
        };

        renderModalContent();
        document.body.appendChild(modalEl);
    }
    /**
     * Abre o modal ou diálogo para aplicação de glosa contratual no protocolo selecionado
     */
    async abrirModalAplicarGlosa(protocoloOrId) {
        if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
            const role = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
            if (role === 'manutentor') {
                this.exibirModalErroHTML('Acesso Restrito', 'Apenas administradores possuem permissão para aplicar ou gerenciar glosas contratuais.');
                return;
            }
        }
        const item = (this.chamadosList || window.chamadosListCache || []).find(o => 
            String(o.protocolo || '').toUpperCase() === String(protocoloOrId || '').toUpperCase() || 
            String(o.id || '') === String(protocoloOrId)
        );
        if (!item) {
            this.exibirModalErroHTML('Não Encontrada', 'Ordem de serviço não encontrada para aplicação de glosa.');
            return;
        }

        // Se existir o modal no DOM, exibe-o; caso contrário cria dinamicamente
        let modal = document.getElementById('modalAplicarGlosaAdmin');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'modalAplicarGlosaAdmin';
            modal.className = 'fixed inset-0 z-[70000] hidden flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-md';
            modal.innerHTML = `
                <div class="bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden text-on-surface">
                    <div class="flex items-center justify-between gap-2 px-3.5 py-3 sm:px-5 sm:py-4 border-b border-outline-variant bg-surface-container-low">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="material-symbols-outlined text-error text-[22px] shrink-0">gavel</span>
                            <h3 class="font-bold text-sm text-on-surface min-w-0 break-words" id="modalGlosaTitulo">Aplicar Glosa Contratual</h3>
                        </div>
                        <button type="button" onclick="document.getElementById('modalAplicarGlosaAdmin').classList.add('hidden')" class="text-on-surface-variant/70 hover:text-on-surface p-1.5 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg shrink-0">
                            <span class="material-symbols-outlined text-xl">close</span>
                        </button>
                    </div>
                    <form id="formAplicarGlosaAdmin" class="p-3.5 sm:p-5 space-y-4 text-xs" onsubmit="event.preventDefault(); window.osController.confirmarAplicacaoGlosa();">
                        <input type="hidden" id="glosa_form_protocolo" value="" />
                        <div>
                            <label class="font-bold text-on-surface-variant block mb-1">Regra / Infração Contratual:</label>
                            <select id="glosa_form_regra" class="w-full text-xs border border-outline-variant rounded-lg p-2.5 bg-surface-container-lowest text-on-surface focus:ring-1 focus:ring-secondary outline-none" onchange="window.osController.onSelectRegraGlosa(this.value)">
                                <option value="sem_plaqueta" data-art="Item 7.6.3" data-perc="20">Ausência / Ilegibilidade de Plaqueta (-20%) - Item 7.6.3</option>
                                <option value="foto_inadequada" data-art="Item 8.3.1.1" data-perc="20">Foto sem Derredores / Detalhes Incompletos (-20%) - Item 8.3.1.1</option>
                                <option value="foto_ausente_incompleta" data-art="Item 8.3.1.3" data-perc="100">Falta de Registro Fotográfico Antes/Depois (-100%) - Item 8.3.1.3</option>
                                <option value="falta_checkin_checkout" data-art="Item 8.4.3" data-perc="15">Descumprimento Check-in/Check-out no App (-15%) - Item 8.4.3</option>
                                <option value="atraso_execucao" data-art="Item 7.1.4" data-perc="10">Atraso na Execução (10% por dia útil) - Item 7.1.4</option>
                                <option value="personalizada" data-art="Administrativo" data-perc="0">Outra Glosa / Penalidade Personalizada</option>
                            </select>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="font-bold text-on-surface-variant block mb-1">Artigo / Referência TR:</label>
                                <input type="text" id="glosa_form_artigo" value="Item 7.6.3" class="w-full text-xs border border-outline-variant rounded-lg p-2 bg-surface-container-lowest" required />
                            </div>
                            <div>
                                <label class="font-bold text-on-surface-variant block mb-1">% Glosa (Desconto):</label>
                                <div class="flex items-center gap-1">
                                    <input type="number" step="0.5" min="1" max="100" id="glosa_form_perc" value="20" class="w-full text-xs font-bold border border-outline-variant rounded-lg p-2 bg-surface-container-lowest" required />
                                    <span class="font-bold text-on-surface-variant">%</span>
                                </div>
                            </div>
                        </div>
                        <div>
                            <label class="font-bold text-on-surface-variant block mb-1">Motivo / Descrição da Não Conformidade:</label>
                            <textarea id="glosa_form_motivo" rows="3" class="w-full text-xs border border-outline-variant rounded-lg p-2 bg-surface-container-lowest text-on-surface focus:ring-1 focus:ring-secondary outline-none" placeholder="Informe detalhadamente o motivo da penalidade ou evidência encontrada..." required></textarea>
                        </div>
                        <div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-outline-variant/40">
                            <button type="button" onclick="document.getElementById('modalAplicarGlosaAdmin').classList.add('hidden')" class="px-4 py-2 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-semibold text-on-surface-variant bg-surface-container-low hover:bg-surface-container-high transition-colors">
                                Cancelar
                            </button>
                            <button type="submit" id="btnConfirmarGlosaAdmin" class="px-4 py-2 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-bold text-on-error bg-error hover:opacity-90 shadow-2xs transition-colors flex items-center gap-1.5">
                                <span class="material-symbols-outlined text-[16px]">gavel</span>
                                <span>Salvar e Aplicar Glosa</span>
                            </button>
                        </div>
                    </form>
                </div>
            `;
            document.body.appendChild(modal);
        }

        const inpProt = document.getElementById('glosa_form_protocolo');
        const titModal = document.getElementById('modalGlosaTitulo');
        if (inpProt) inpProt.value = item.protocolo || item.id;
        if (titModal) titModal.innerText = `Aplicar Glosa no Protocolo #${item.protocolo || item.id}`;

        // Reset fields
        const selRegra = document.getElementById('glosa_form_regra');
        if (selRegra) {
            selRegra.selectedIndex = 0;
            this.onSelectRegraGlosa(selRegra.value);
        }
        const txtMotivo = document.getElementById('glosa_form_motivo');
        if (txtMotivo) txtMotivo.value = '';

        modal.classList.remove('hidden');
    }

    onSelectRegraGlosa(val) {
        const sel = document.getElementById('glosa_form_regra');
        const opt = sel ? sel.options[sel.selectedIndex] : null;
        const inpArt = document.getElementById('glosa_form_artigo');
        const inpPerc = document.getElementById('glosa_form_perc');

        if (opt && inpArt && inpPerc) {
            inpArt.value = opt.getAttribute('data-art') || '';
            inpPerc.value = opt.getAttribute('data-perc') || '10';
        }
    }

    async confirmarAplicacaoGlosa() {
        const prot = document.getElementById('glosa_form_protocolo')?.value;
        const selRegra = document.getElementById('glosa_form_regra');
        const optRegra = selRegra ? selRegra.options[selRegra.selectedIndex] : null;
        const art = document.getElementById('glosa_form_artigo')?.value || '';
        const perc = parseFloat(document.getElementById('glosa_form_perc')?.value) || 0;
        const motivo = document.getElementById('glosa_form_motivo')?.value?.trim() || '';

        if (!prot || perc <= 0 || !motivo) {
            this.exibirModalErroHTML('Campos Obrigatórios', 'Por favor, preencha todos os campos obrigatórios da glosa corretamente.');
            return;
        }

        const btn = document.getElementById('btnConfirmarGlosaAdmin');
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="material-symbols-outlined text-[16px] animate-spin">sync</span> Salvando...';
        }

        try {
            const list = (this.chamadosList || window.chamadosListCache || []);
            const item = list.find(o => String(o.protocolo || '').toUpperCase() === String(prot).toUpperCase() || String(o.id || '') === String(prot));
            const glosasAtuais = (item && Array.isArray(item.glosas)) ? [...item.glosas] : [];

            // Obter usuário da sessão
            let aplicador = 'Administrador';
            if (window.LogsRepository) {
                const logsRepo = typeof window.LogsRepository === 'function' ? new window.LogsRepository() : window.LogsRepository;
                const info = await logsRepo.getCurrentUserInfo();
                if (info && (info.nome || info.email)) aplicador = info.nome || info.email;
            }

            const novaGlosa = {
                id: (selRegra?.value || 'glosa') + '_' + Date.now(),
                regraId: selRegra?.value || 'personalizada',
                nome: optRegra ? optRegra.text.split(' - ')[0] : 'Glosa Administrativa',
                artigoTR: art,
                percentual: perc,
                motivo: motivo,
                anistiado: false,
                justificativa_anistia: '',
                aplicado_por: aplicador,
                data_aplicacao: new Date().toISOString(),
                origem: 'ADMIN'
            };

            glosasAtuais.push(novaGlosa);

            // Persistir no Supabase
            await this.salvarGlosasNoBanco(prot, glosasAtuais);

            if (window.NotificacoesService && typeof window.NotificacoesService.notificarGlosa === 'function') {
                window.NotificacoesService.notificarGlosa({
                    acao: 'aplicada',
                    protocolo: prot,
                    nomeGlosa: novaGlosa.nome,
                    percentual: perc,
                    artigoTR: novaGlosa.artigoTR,
                    motivo: motivo,
                    origemTela: 'Painel'
                });
            }

            // Atualizar modelo em memória
            if (item) item.glosas = glosasAtuais;

            // Registrar Log de Auditoria
            if (window.LogsRepository) {
                const logsRepo = typeof window.LogsRepository === 'function' ? new window.LogsRepository() : window.LogsRepository;
                const logFn = logsRepo.registrarLog || logsRepo.inserirLog;
                if (typeof logFn === 'function') {
                    await logFn.call(logsRepo, {
                        protocolo: prot,
                        tipoAcao: 'AUDITORIA',
                        tipo_acao: 'AUDITORIA',
                        descricao: `Glosa Contratual aplicada (${novaGlosa.nome} -${perc}%): ${motivo}`,
                        dadosNovos: novaGlosa,
                        dados_novos: novaGlosa,
                        origemTela: 'Painel'
                    });
                }
            }

            document.getElementById('modalAplicarGlosaAdmin')?.classList.add('hidden');

            // Atualiza o modal de detalhes aberto
            await this.abrirDetalhesOSModal(prot);

            this.exibirModalSucessoHTML(
                'Glosa Aplicada com Sucesso',
                `A glosa de <strong class="text-rose-700 font-bold">-${perc}%</strong> foi aplicada e registrada com sucesso ao protocolo <strong class="text-on-surface font-bold">#${prot}</strong>.`
            );
        } catch (err) {
            console.error('❌ Erro ao salvar glosa:', err);
            this.exibirModalErroHTML(
                'Erro ao Salvar Glosa',
                `Ocorreu um erro ao salvar a glosa no banco de dados: ${err.message || err}`
            );
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<span class="material-symbols-outlined text-[16px]">gavel</span> <span>Salvar e Aplicar Glosa</span>';
            }
        }
    }

    async alternarAnistiaGlosa(prot, glosaIndex, anistiar = true) {
        if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
            const role = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
            if (role === 'manutentor') {
                this.exibirModalErroHTML('Acesso Restrito', 'Apenas administradores possuem permissão para anistiar ou reativar glosas.');
                return;
            }
        }
        const list = (this.chamadosList || window.chamadosListCache || []);
        const item = list.find(o => String(o.protocolo || '').toUpperCase() === String(prot).toUpperCase() || String(o.id || '') === String(prot));
        if (!item || !item.glosas || !item.glosas[glosaIndex]) return;

        const glosa = item.glosas[glosaIndex];

        const executarAlteracao = async (justificativa = '') => {
            const glosas = [...item.glosas];
            glosas[glosaIndex].anistiado = anistiar;
            glosas[glosaIndex].justificativa_anistia = justificativa;
            glosas[glosaIndex].data_anistia = new Date().toISOString();

            try {
                await this.salvarGlosasNoBanco(prot, glosas);
                item.glosas = glosas;

                if (window.NotificacoesService && typeof window.NotificacoesService.notificarGlosa === 'function') {
                    window.NotificacoesService.notificarGlosa({
                        acao: anistiar ? 'anistiada' : 'reativada',
                        protocolo: prot,
                        nomeGlosa: glosa.nome || 'Glosa Contratual',
                        percentual: glosa.percentual || 0,
                        artigoTR: glosa.artigoTR || '',
                        motivo: justificativa,
                        origemTela: 'Painel'
                    });
                }

                if (window.LogsRepository) {
                    const logsRepo = typeof window.LogsRepository === 'function' ? new window.LogsRepository() : window.LogsRepository;
                    const logFn = logsRepo.registrarLog || logsRepo.inserirLog;
                    if (typeof logFn === 'function') {
                        await logFn.call(logsRepo, {
                            protocolo: prot,
                            tipoAcao: 'AUDITORIA',
                            tipo_acao: 'AUDITORIA',
                            descricao: anistiar ? `Glosa anistiada pelo fiscal: ${justificativa || 'Sem justificativa'}` : `Glosa reativada pelo fiscal`,
                            dadosNovos: glosas[glosaIndex],
                            dados_novos: glosas[glosaIndex],
                            origemTela: 'Painel'
                        });
                    }
                }

                await this.abrirDetalhesOSModal(prot);

                // Notifica a tela de Medição para recalcular imediatamente
                window.dispatchEvent(new CustomEvent('glosa-anistia-atualizada', { detail: { protocolo: prot } }));
                if (window.medicaoController && typeof window.medicaoController.processarECalcular === 'function') {
                    if (window.medicaoController.medicaoService) {
                        window.medicaoController.medicaoService.overrides = window.medicaoController.medicaoService.carregarOverrides();
                    }
                    window.medicaoController.processarECalcular();
                    if (typeof window.medicaoController.renderMedicaoMensal === 'function') {
                        window.medicaoController.renderMedicaoMensal();
                    }
                }

                this.exibirModalSucessoHTML(
                    anistiar ? 'Glosa Anistiada' : 'Glosa Reativada',
                    anistiar 
                        ? `A glosa <strong>${glosa.nome || 'selecionada'}</strong> foi relevada/anistiada com sucesso para o protocolo <strong>#${prot}</strong>.`
                        : `A glosa <strong>${glosa.nome || 'selecionada'}</strong> foi reativada para o protocolo <strong>#${prot}</strong>.`
                );
            } catch (err) {
                this.exibirModalErroHTML('Erro na Operação', 'Erro ao atualizar status da glosa: ' + (err.message || err));
            }
        };

        if (typeof window.showConfirmModal === 'function') {
            window.showConfirmModal({
                title: anistiar ? 'Anistiar / Relevar Glosa' : 'Reativar Glosa',
                message: anistiar 
                    ? `Deseja anistiar a glosa <strong class="text-on-surface">${glosa.nome || 'selecionada'} (-${glosa.percentual || 0}%)</strong> do protocolo <strong>#${prot}</strong>?`
                    : `Deseja reativar o desconto de <strong class="text-rose-700">-${glosa.percentual || 0}%</strong> desta glosa?`,
                icon: anistiar ? 'verified' : 'gavel',
                iconBgClass: anistiar ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700',
                confirmBtnClass: anistiar ? 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold' : 'bg-amber-600 hover:bg-amber-700 text-white font-bold',
                confirmText: anistiar ? 'Anistiar Glosa' : 'Reativar Glosa',
                showJustification: anistiar,
                requireJustification: false,
                onConfirm: (just) => executarAlteracao(just)
            });
        } else {
            executarAlteracao('');
        }
    }

    async alternarAnistiaGlosaAutomatica(prot, regraId, anistiar = true, perc = 0) {
        if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
            const role = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
            if (role === 'manutentor') {
                this.exibirModalErroHTML('Acesso Restrito', 'Apenas administradores possuem permissão para anistiar ou reativar glosas.');
                return;
            }
        }
        const medService = (window.medicaoController && window.medicaoController.medicaoService) || this.medicaoService || (window.MedicaoService ? new window.MedicaoService() : null);
        if (!medService) {
            this.exibirModalErroHTML('Serviço Indisponível', 'MedicaoService não está carregado.');
            return;
        }

        const nomeRegra = regraId === 'atraso_execucao' ? 'Atraso na Conclusão da OS' : (regraId === 'sem_plaqueta' ? 'Ausência/Avaria de Plaqueta' : regraId);

        const executarAlteracaoAutomatica = async (justificativa = '') => {
            try {
                // 1. Salva override no MedicaoService (localStorage e memória)
                medService.salvarOverrideOS(prot, regraId, !anistiar, justificativa);

                if (window.NotificacoesService && typeof window.NotificacoesService.notificarGlosa === 'function') {
                    window.NotificacoesService.notificarGlosa({
                        acao: anistiar ? 'anistiada' : 'reativada',
                        protocolo: prot,
                        nomeGlosa: nomeRegra,
                        percentual: perc,
                        motivo: justificativa,
                        origemTela: 'Painel'
                    });
                }

                // 2. Se a OS tiver glosa persistida em ordens_servico no Supabase com o mesmo id, sincroniza também
                const list = (this.chamadosList || window.chamadosListCache || []);
                const item = list.find(o => String(o.protocolo || '').toUpperCase() === String(prot).toUpperCase() || String(o.id || '') === String(prot));
                if (item && Array.isArray(item.glosas) && item.glosas.length > 0) {
                    const gIdx = item.glosas.findIndex(g => g.id === regraId || g.regraId === regraId);
                    if (gIdx >= 0) {
                        item.glosas[gIdx].anistiado = anistiar;
                        item.glosas[gIdx].justificativa_anistia = justificativa;
                        item.glosas[gIdx].data_anistia = new Date().toISOString();
                        await this.salvarGlosasNoBanco(prot, item.glosas);
                    }
                }

                // 3. Registra log de auditoria
                if (window.LogsRepository) {
                    const logsRepo = typeof window.LogsRepository === 'function' ? new window.LogsRepository() : window.LogsRepository;
                    const logFn = logsRepo.registrarLog || logsRepo.inserirLog;
                    if (typeof logFn === 'function') {
                        await logFn.call(logsRepo, {
                            protocolo: prot,
                            tipoAcao: 'AUDITORIA',
                            tipo_acao: 'AUDITORIA',
                            descricao: anistiar 
                                ? `Glosa Automática TR (${nomeRegra}) anistiada pelo fiscal: ${justificativa || 'Sem justificativa'}` 
                                : `Glosa Automática TR (${nomeRegra}) reativada pelo fiscal`,
                            dadosNovos: { regraId, perc, anistiado: anistiar, justificativa },
                            dados_novos: { regraId, perc, anistiado: anistiar, justificativa },
                            origemTela: 'Painel'
                        });
                    }
                }

                // 4. Re-renderiza o modal de detalhes
                await this.abrirDetalhesOSModal(prot);

                // Notifica a tela de Medição para recalcular imediatamente
                window.dispatchEvent(new CustomEvent('glosa-anistia-atualizada', { detail: { protocolo: prot, regraId, anistiar } }));
                if (window.medicaoController && typeof window.medicaoController.processarECalcular === 'function') {
                    if (window.medicaoController.medicaoService) {
                        window.medicaoController.medicaoService.overrides = window.medicaoController.medicaoService.carregarOverrides();
                    }
                    window.medicaoController.processarECalcular();
                    if (typeof window.medicaoController.renderMedicaoMensal === 'function') {
                        window.medicaoController.renderMedicaoMensal();
                    }
                }

                this.exibirModalSucessoHTML(
                    anistiar ? 'Glosa TR Anistiada' : 'Glosa TR Reativada',
                    anistiar 
                        ? `A glosa automática do TR (<strong>${nomeRegra}</strong> -${perc}%) foi relevada/anistiada com sucesso para o protocolo <strong>#${prot}</strong>.`
                        : `A glosa automática do TR (<strong>${nomeRegra}</strong> -${perc}%) foi reativada com sucesso para o protocolo <strong>#${prot}</strong>.`
                );
            } catch (err) {
                this.exibirModalErroHTML('Erro na Operação', 'Erro ao atualizar status da regra do TR: ' + (err.message || err));
            }
        };

        if (typeof window.showConfirmModal === 'function') {
            window.showConfirmModal({
                title: anistiar ? 'Anistiar Glosa Automática do TR' : 'Reativar Glosa do TR',
                message: anistiar 
                    ? `Deseja anistiar a infração do TR <strong class="text-on-surface">${nomeRegra} (-${perc}%)</strong> para o protocolo <strong>#${prot}</strong>?`
                    : `Deseja reativar a penalidade de <strong class="text-amber-700">-${perc}%</strong> desta infração do TR?`,
                icon: anistiar ? 'verified' : 'gavel',
                iconBgClass: anistiar ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700',
                confirmBtnClass: anistiar ? 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold' : 'bg-amber-600 hover:bg-amber-700 text-white font-bold',
                confirmText: anistiar ? 'Anistiar Glosa TR' : 'Reativar Glosa TR',
                showJustification: anistiar,
                requireJustification: false,
                onConfirm: (just) => executarAlteracaoAutomatica(just)
            });
        } else {
            executarAlteracaoAutomatica('');
        }
    }

    async removerGlosaOS(prot, glosaIndex) {
        if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
            const role = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
            if (role === 'manutentor') {
                this.exibirModalErroHTML('Acesso Restrito', 'Apenas administradores possuem permissão para excluir glosas.');
                return;
            }
        }
        const list = (this.chamadosList || window.chamadosListCache || []);
        const item = list.find(o => String(o.protocolo || '').toUpperCase() === String(prot).toUpperCase() || String(o.id || '') === String(prot));
        if (!item || !item.glosas || !item.glosas[glosaIndex]) return;

        const removida = item.glosas[glosaIndex];

        const executarRemocao = async () => {
            const glosas = item.glosas.filter((_, idx) => idx !== glosaIndex);

            try {
                await this.salvarGlosasNoBanco(prot, glosas);
                item.glosas = glosas;

                if (window.LogsRepository) {
                    const logsRepo = typeof window.LogsRepository === 'function' ? new window.LogsRepository() : window.LogsRepository;
                    const logFn = logsRepo.registrarLog || logsRepo.inserirLog;
                    if (typeof logFn === 'function') {
                        await logFn.call(logsRepo, {
                            protocolo: prot,
                            tipoAcao: 'AUDITORIA',
                            tipo_acao: 'AUDITORIA',
                            descricao: `Glosa removida (${removida.nome || removida.regra}): ${removida.motivo || ''}`,
                            dadosAnteriores: removida,
                            dados_anteriores: removida,
                            origemTela: 'Painel'
                        });
                    }
                }

                await this.abrirDetalhesOSModal(prot);

                // Notifica a tela de Medição para recalcular imediatamente
                window.dispatchEvent(new CustomEvent('glosa-anistia-atualizada', { detail: { protocolo: prot } }));
                if (window.medicaoController && typeof window.medicaoController.processarECalcular === 'function') {
                    if (window.medicaoController.medicaoService) {
                        window.medicaoController.medicaoService.overrides = window.medicaoController.medicaoService.carregarOverrides();
                    }
                    window.medicaoController.processarECalcular();
                    if (typeof window.medicaoController.renderMedicaoMensal === 'function') {
                        window.medicaoController.renderMedicaoMensal();
                    }
                }

                this.exibirModalSucessoHTML(
                    'Glosa Removida',
                    `A glosa <strong>${removida.nome || 'selecionada'}</strong> foi excluída do protocolo <strong>#${prot}</strong>.`
                );
            } catch (err) {
                this.exibirModalErroHTML('Erro ao Excluir', 'Erro ao excluir glosa: ' + (err.message || err));
            }
        };

        if (typeof window.showConfirmModal === 'function') {
            window.showConfirmModal({
                title: 'Excluir Glosa',
                message: `Deseja realmente remover permanentemente a glosa <strong class="text-rose-700">${removida.nome || 'selecionada'} (-${removida.percentual || 0}%)</strong> do protocolo <strong>#${prot}</strong>?`,
                icon: 'delete',
                iconBgClass: 'bg-rose-100 text-rose-700',
                confirmBtnClass: 'bg-rose-600 hover:bg-rose-700 text-white font-bold',
                confirmText: 'Excluir Glosa',
                showJustification: false,
                onConfirm: () => executarRemocao()
            });
        } else {
            executarRemocao();
        }
    }

    async salvarGlosasNoBanco(prot, glosasList) {
        if (!window.supabaseClient) {
            console.warn('⚠️ Supabase client indisponível, alteração apenas local');
            return;
        }

        const client = window.supabaseClient;
        const cleanProt = String(prot || '').replace(/^#/, '').trim();

        const isNumericId = /^\d+$/.test(cleanProt);
        const filterClause = isNumericId
            ? `protocolo.eq.${cleanProt},protocolo.ilike.${cleanProt},id.eq.${cleanProt}`
            : `protocolo.eq.${cleanProt},protocolo.ilike.${cleanProt}`;

        // 1. Tenta atualizar em ordens_servico por protocolo ou ID
        let res = await client
            .from('ordens_servico')
            .update({ glosas: glosasList })
            .or(filterClause)
            .select();

        let updated = res.data && res.data.length > 0;

        // 2. Se não atualizou nada ou deu erro de tabela, tenta em ordens_servico_pracas
        if (!updated) {
            let resPracas = await client
                .from('ordens_servico_pracas')
                .update({ glosas: glosasList })
                .or(filterClause)
                .select();
            if (resPracas.data && resPracas.data.length > 0) {
                updated = true;
            } else if (resPracas.error && !res.error) {
                // mantém erro anterior se houver
            }
        }

        // 3. Se ainda não atualizou, tenta em chamados legado
        if (!updated) {
            let resLeg = await client
                .from('chamados')
                .update({ glosas: glosasList })
                .or(filterClause)
                .select();
            if (resLeg.data && resLeg.data.length > 0) {
                updated = true;
            }
        }

        // 4. Limpa e atualiza cache em sessionStorage para garantir consistência
        try {
            if (window.ChamadosRepository) {
                const repo = typeof window.ChamadosRepository === 'function' ? new window.ChamadosRepository() : window.ChamadosRepository;
                if (typeof repo.clearCache === 'function') repo.clearCache();
            } else {
                sessionStorage.removeItem('chamados_repo_cache_v1');
            }
        } catch (eCache) {
            console.warn('⚠️ Erro ao invalidar cache repo:', eCache);
        }

        // Atualiza no cache de sessionStorage se ainda existir
        try {
            const cachedRaw = sessionStorage.getItem('chamados_repo_cache_v1');
            if (cachedRaw) {
                const parsed = JSON.parse(cachedRaw);
                if (parsed && Array.isArray(parsed.data)) {
                    const rowMatch = parsed.data.find(r => 
                        String(r.protocolo || '').toUpperCase() === cleanProt.toUpperCase() ||
                        String(r.id || '') === cleanProt
                    );
                    if (rowMatch) {
                        rowMatch.glosas = glosasList;
                        sessionStorage.setItem('chamados_repo_cache_v1', JSON.stringify(parsed));
                    }
                }
            }
        } catch(eUpCache) {}

        if (res.error && !updated) {
            console.error('❌ Erro no update do Supabase:', res.error);
            throw new Error(res.error.message || 'Erro ao persistir glosas no banco.');
        }
    }

    /**
     * Exibe modal padrão de confirmação/sucesso em HTML sem utilizar alert nativo do navegador
     */
    exibirModalSucessoHTML(titulo, mensagem) {
        if (typeof window.showConfirmModal === 'function') {
            window.showConfirmModal({
                title: titulo,
                message: mensagem,
                icon: 'check_circle',
                iconBgClass: 'bg-emerald-100 text-emerald-700',
                confirmBtnClass: 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold',
                confirmText: 'Entendido',
                showJustification: false,
                showCancelBtn: false,
                onConfirm: () => {}
            });
            return;
        }

        let m = document.getElementById('modalSucessoPainelHTML');
        if (m) m.remove();
        m = document.createElement('div');
        m.id = 'modalSucessoPainelHTML';
        m.className = 'fixed inset-0 z-[70000] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md transition-opacity';
        m.innerHTML = `
            <div class="bg-surface-container-lowest border border-outline-variant text-on-surface rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 text-center animate-fade-in-up">
                <div class="w-12 h-12 rounded-full bg-success-container text-on-success-container flex items-center justify-center mx-auto flex-shrink-0">
                    <span class="material-symbols-outlined text-[28px]">check_circle</span>
                </div>
                <div class="space-y-1">
                    <h3 class="font-bold text-base text-on-surface">${titulo}</h3>
                    <p class="text-xs font-medium text-on-surface-variant leading-relaxed">${mensagem}</p>
                </div>
                <div class="pt-2">
                    <button type="button" onclick="document.getElementById('modalSucessoPainelHTML').remove()" class="w-full py-2 bg-success hover:opacity-90 active:scale-95 text-on-success text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer">
                        Entendido
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(m);
    }

    exibirModalErroHTML(titulo, mensagem) {
        if (typeof window.showConfirmModal === 'function') {
            window.showConfirmModal({
                title: titulo,
                message: mensagem,
                icon: 'error',
                iconBgClass: 'bg-rose-100 text-rose-700',
                confirmBtnClass: 'bg-rose-600 hover:bg-rose-700 text-white font-bold',
                confirmText: 'Fechar',
                showJustification: false,
                showCancelBtn: false,
                onConfirm: () => {}
            });
            return;
        }

        let m = document.getElementById('modalErroPainelHTML');
        if (m) m.remove();
        m = document.createElement('div');
        m.id = 'modalErroPainelHTML';
        m.className = 'fixed inset-0 z-[70000] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md transition-opacity';
        m.innerHTML = `
            <div class="bg-surface-container-lowest border border-outline-variant text-on-surface rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 text-center animate-fade-in-up">
                <div class="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center mx-auto flex-shrink-0">
                    <span class="material-symbols-outlined text-[28px]">error</span>
                </div>
                <div class="space-y-1">
                    <h3 class="font-bold text-base text-on-surface">${titulo}</h3>
                    <p class="text-xs font-medium text-on-surface-variant leading-relaxed">${mensagem}</p>
                </div>
                <div class="pt-2">
                    <button type="button" onclick="document.getElementById('modalErroPainelHTML').remove()" class="w-full py-2 bg-error hover:opacity-90 active:scale-95 text-on-error text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer">
                        Fechar
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(m);
    }

    /**
     * Abre modal para adicionar uma nova observação/apontamento na OS
     * Registra como log no histórico (logs_protocolos) e recarrega os logs no modal de detalhes
     * @param {string} protocoloOrId
     */
    abrirModalAdicionarObservacao(protocoloOrId) {
        const rawList = (this.chamadosList && this.chamadosList.length > 0)
            ? this.chamadosList
            : (window.chamadosListCache || window.dadosOSsAbertasCache || (window.currentModalItem ? [window.currentModalItem] : []));

        const upperProt = String(protocoloOrId || '').replace(/^#/, '').trim().toUpperCase();

        let item = rawList.find(c => {
            const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
            const id = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === upperProt || id === upperProt;
        });

        if (!item && window.currentModalItem) {
            const currProt = String(window.currentModalItem.protocolo || '').replace(/^#/, '').trim().toUpperCase();
            const currId = String(window.currentModalItem.id || '').replace(/^#/, '').trim().toUpperCase();
            if (currProt === upperProt || currId === upperProt) {
                item = window.currentModalItem;
            }
        }

        const protocol = item ? (item.protocolo || protocoloOrId) : protocoloOrId;
        if (!protocol) {
            window.showAlertModal('Protocolo não informado.');
            return;
        }

        let existingModal = document.getElementById('modalAdicionarObservacaoOS');
        if (existingModal) existingModal.remove();

        const modalEl = document.createElement('div');
        modalEl.id = 'modalAdicionarObservacaoOS';
        modalEl.className = 'fixed inset-0 z-[70000] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md transition-opacity';

        const endTexto = item ? (item.endereco || 'Endereço da OS') : '';

        modalEl.innerHTML = `
            <div class="bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col text-on-surface animate-fade-in-up">
                <!-- Header -->
                <div class="px-5 py-4 border-b border-outline-variant/60 bg-surface-container-low flex justify-between items-center">
                    <div class="flex items-center gap-3">
                        <div class="w-9 h-9 rounded-xl bg-warning-container text-on-warning-container flex items-center justify-center flex-shrink-0">
                            <span class="material-symbols-outlined text-[20px]">add_comment</span>
                        </div>
                        <div>
                            <h3 class="font-bold text-sm text-on-surface">Nova Observação / Apontamento</h3>
                            <p class="text-[11px] text-on-surface-variant font-medium">Protocolo: <span class="font-mono font-bold text-warning">#${protocol}</span> ${endTexto ? `• ${endTexto}` : ''}</p>
                        </div>
                    </div>
                    <button type="button" onclick="document.getElementById('modalAdicionarObservacaoOS').remove()" class="p-1 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer">
                        <span class="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                <!-- Formulário -->
                <div class="p-5 space-y-3.5">
                    <div>
                        <label class="block text-xs font-bold text-secondary mb-1.5 flex items-center gap-1.5">
                            <span class="material-symbols-outlined text-[15px] text-warning">edit_note</span>
                            <span>Descrição da Observação:</span>
                        </label>
                        <textarea id="txtNovaObservacaoOS" rows="4" placeholder="Digite as informações, anotações técnicas, histórico ou parecer sobre esta OS..." class="w-full text-xs p-3 rounded-xl border border-outline-variant/80 bg-surface-container-lowest text-on-surface focus:outline-hidden focus:ring-2 focus:ring-warning focus:border-warning transition-all resize-y placeholder:text-on-surface-variant/50"></textarea>
                        <p class="text-[10.5px] text-on-surface-variant mt-1.5 flex items-center gap-1">
                            <span class="material-symbols-outlined text-[13px] text-secondary">info</span>
                            <span>Esta observação será registrada permanentemente no histórico cronológico do protocolo.</span>
                        </p>
                    </div>
                </div>

                <!-- Rodapé -->
                <div class="px-5 py-3.5 border-t border-outline-variant/60 bg-surface-container-low/70 flex justify-end items-center gap-2">
                    <button type="button" onclick="document.getElementById('modalAdicionarObservacaoOS').remove()" class="px-4 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer">
                        Cancelar
                    </button>
                    <button type="button" id="btnSalvarObservacaoOS" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-warning hover:opacity-90 active:scale-95 text-on-warning transition-all shadow-xs cursor-pointer">
                        <span class="material-symbols-outlined text-[16px]">save</span>
                        <span>Salvar Observação</span>
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(modalEl);

        const txtArea = document.getElementById('txtNovaObservacaoOS');
        if (txtArea) txtArea.focus();

        const btnSalvar = document.getElementById('btnSalvarObservacaoOS');
        if (btnSalvar) {
            btnSalvar.onclick = async () => {
                const texto = (txtArea ? txtArea.value : '').trim();
                if (!texto) {
                    window.showAlertModal('Por favor, informe o texto da observação antes de salvar.');
                    if (txtArea) txtArea.focus();
                    return;
                }

                btnSalvar.disabled = true;
                btnSalvar.innerHTML = `<span class="material-symbols-outlined text-[16px] animate-spin">sync</span><span>Salvando...</span>`;

                try {
                    const serv = this.service || (window.ChamadosService ? new window.ChamadosService() : null);
                    if (!serv) {
                        throw new Error('Serviço ChamadosService não disponível.');
                    }
                    const origemTela = (window.location.pathname || '').toLowerCase().includes('mapa') ? 'Mapa' : 'Painel';
                    await serv.adicionarObservacaoOS(protocol, texto, origemTela);

                    // Fecha o modal de formulário
                    modalEl.remove();

                    // Recarrega a listagem de logs no modal de detalhes se estiver aberto
                    if (typeof this.carregarLogsNoModal === 'function') {
                        await this.carregarLogsNoModal(protocol);
                    } else if (window.osController && typeof window.osController.carregarLogsNoModal === 'function') {
                        await window.osController.carregarLogsNoModal(protocol);
                    } else if (window.OSController && typeof window.OSController.prototype.carregarLogsNoModal === 'function') {
                        const tempCtrl = new window.OSController();
                        await tempCtrl.carregarLogsNoModal(protocol);
                    }

                    // Toast de confirmação
                    const toast = document.createElement('div');
                    toast.className = 'fixed bottom-5 right-5 z-[999999] px-4 py-2.5 rounded-xl bg-primary-container text-on-primary text-xs font-semibold shadow-2xl flex items-center gap-2 border border-outline/40 animate-fade-in-up';
                    toast.innerHTML = `<span class="material-symbols-outlined text-[18px] text-emerald-400">check_circle</span><span>Observação adicionada com sucesso!</span>`;
                    document.body.appendChild(toast);
                    setTimeout(() => toast.remove(), 3500);

                } catch (err) {
                    console.error('❌ Erro ao adicionar observação:', err);
                    window.showAlertModal('Erro ao salvar observação: ' + (err.message || err));
                    btnSalvar.disabled = false;
                    btnSalvar.innerHTML = `<span class="material-symbols-outlined text-[16px]">save</span><span>Salvar Observação</span>`;
                }
            };
        }
    }
}


// =========================================================================
// FUNÇÕES GLOBAIS DE AÇÕES DA OS
// =========================================================================

window.abrirModalAdicionarObservacao = function(protocoloOrId) {
    const path = (window.location.pathname || '').toLowerCase();
    const sidebar = document.querySelector('app-sidebar');
    const activePage = sidebar ? sidebar.getAttribute('active') : '';
    const isAuditoria = path.includes('auditoria') || activePage === 'auditoria' || !!document.getElementById('tabelaChamadosAuditoria');

    if (isAuditoria) {
        if (window.osController && typeof window.osController.abrirModalAdicionarObservacao === 'function') {
            return window.osController.abrirModalAdicionarObservacao(protocoloOrId);
        }
        if (window.osController && typeof window.osController.abrirModalAdicionarObservacao === 'function') {
            return window.osController.abrirModalAdicionarObservacao(protocoloOrId);
        }
    } else {
        if (window.osController && typeof window.osController.abrirModalAdicionarObservacao === 'function') {
            return window.osController.abrirModalAdicionarObservacao(protocoloOrId);
        }
        if (window.osController && typeof window.osController.abrirModalAdicionarObservacao === 'function') {
            return window.osController.abrirModalAdicionarObservacao(protocoloOrId);
        }
    }

    // Fallback: instancia temporária ou busca genérica
    if (window.OSController) {
        const ctrl = window.osController || new window.OSController();
        return ctrl.abrirModalAdicionarObservacao(protocoloOrId);
    }
    if (window.OSController) {
        const ctrl = window.osController || new window.OSController();
        return ctrl.abrirModalAdicionarObservacao(protocoloOrId);
    }
};

window.editarMateriaisAdmin = function(id) {
    const path = (window.location.pathname || '').toLowerCase();
    const sidebar = document.querySelector('app-sidebar');
    const activePage = sidebar ? sidebar.getAttribute('active') : '';
    const isAuditoria = path.includes('auditoria') || activePage === 'auditoria' || !!document.getElementById('tabelaChamadosAuditoria');

    if (isAuditoria) {
        if (window.osController && typeof window.osController.abrirModalEdicaoMateriais === 'function') {
            return window.osController.abrirModalEdicaoMateriais(id);
        }
        if (window.osController && typeof window.osController.abrirModalEdicaoMateriais === 'function') {
            return window.osController.abrirModalEdicaoMateriais(id);
        }
    } else {
        if (window.osController && typeof window.osController.abrirModalEdicaoMateriais === 'function') {
            return window.osController.abrirModalEdicaoMateriais(id);
        }
        if (window.osController && typeof window.osController.abrirModalEdicaoMateriais === 'function') {
            return window.osController.abrirModalEdicaoMateriais(id);
        }
    }
    window.showAlertModal('Funcionalidade de edição de materiais indisponível no momento.');
};

window.abrirDetalhesOSModal = function(id) {
    const path = (window.location.pathname || '').toLowerCase();
    const sidebar = document.querySelector('app-sidebar');
    const activePage = sidebar ? sidebar.getAttribute('active') : '';
    const isAuditoria = path.includes('auditoria') || activePage === 'auditoria' || !!document.getElementById('tabelaChamadosAuditoria');

    if (isAuditoria) {
        if (window.osController && typeof window.osController.abrirDetalhesOSModal === 'function') {
            return window.osController.abrirDetalhesOSModal(id);
        }
        if (window.osController && typeof window.osController.abrirDetalhesOSModal === 'function') {
            return window.osController.abrirDetalhesOSModal(id);
        }
    } else {
        if (window.osController && typeof window.osController.abrirDetalhesOSModal === 'function') {
            return window.osController.abrirDetalhesOSModal(id);
        }
        if (window.osController && typeof window.osController.abrirDetalhesOSModal === 'function') {
            return window.osController.abrirDetalhesOSModal(id);
        }
    }

    if (typeof window.abrirModalDetalhesPrincipal === 'function') {
        window.abrirModalDetalhesPrincipal(id);
    } else {
        console.warn('Controller não encontrado para a OS:', id);
    }
};

window.abrirEdicaoOS = function(idOrItem, event) {
    if (window.osController && typeof window.osController.abrirEdicaoOS === 'function') {
        return window.osController.abrirEdicaoOS(idOrItem, event);
    }
    if (window.osController && typeof window.osController.abrirEdicaoOS === 'function') {
        return window.osController.abrirEdicaoOS(idOrItem, event);
    }
    if (typeof window.fecharDetalhesOSModal === 'function') {
        window.fecharDetalhesOSModal();
    }
    const mDet = document.getElementById('modalDetalhesOSAuditoria');
    if (mDet) mDet.classList.add('hidden');

    if (typeof window.abrirModalEditarOS === 'function') {
        return window.abrirModalEditarOS(typeof idOrItem === 'object' ? idOrItem : { id: idOrItem, protocolo: idOrItem });
    }
};

// Helper utilitário para atualizar apenas a visualização ativa na tela após alteração de status/prioridade
window.reloadActiveViewAfterStatusChange = async function(forceRefresh = true) {
    const path = (window.location.pathname || '').toLowerCase();
    const sidebar = document.querySelector('app-sidebar');
    const activePage = sidebar ? (sidebar.getAttribute('active') || '') : '';
    const isMedicao = path.includes('medicao') || activePage === 'medicao' || !!document.getElementById('medicao-materiais-table');
    const isAuditoria = path.includes('auditoria') || activePage === 'auditoria' || !!document.getElementById('tabelaChamadosAuditoria');

    if (isMedicao) {
        if (window.medicaoController && typeof window.medicaoController.carregarDados === 'function') {
            await window.medicaoController.carregarDados(forceRefresh);
        }
    } else if (isAuditoria) {
        if (window.osController && typeof window.osController.loadData === 'function') {
            await window.osController.loadData();
        }
    } else {
        if (window.osController && typeof window.osController.loadData === 'function') {
            await window.osController.loadData(forceRefresh);
            if (typeof window.applyCombinedFilters === 'function') {
                window.applyCombinedFilters();
            }
        }
    }

    if (typeof window.carregarMapaOSsAbertas === 'function') {
        await window.carregarMapaOSsAbertas(true);
    }
    if (typeof window.carregarDadosMapaOSs === 'function') {
        await window.carregarDadosMapaOSs();
    }
};

window.aprovarOSAdmin = async function(osId) {
    const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.osController ? window.osController.chamadosList : []) || []);
    const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
    const protocol = item ? item.protocolo : osId;

    const doApprove = async () => {
        try {
            const motivoAnt = (item && (item.motivoAprovacao || item.rawRow?.motivo_aprovacao)) ? String(item.motivoAprovacao || item.rawRow?.motivo_aprovacao).trim() : '';
            const justLog = motivoAnt ? `Motivo anterior da pendência: "${motivoAnt}"` : '';
            const repo = new window.ChamadosRepository();
            await repo.updateStatus(protocol || osId, 'Aberta', justLog);
            if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
            
            await window.reloadActiveViewAfterStatusChange(true);
        } catch(err) {
            window.showAlertModal('Erro ao aprovar a Ordem de Serviço: ' + (err.message || err));
        }
    };

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title: 'Aprovar OS',
            message: `Deseja aprovar a Ordem de Serviço <strong class="text-on-surface font-bold">#${protocol}</strong>?<br>Seu status mudará para <strong class="text-emerald-700 font-bold">Em aberto</strong>.`,
            icon: 'check',
            iconBgClass: 'bg-emerald-100 text-emerald-700',
            confirmBtnClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
            confirmText: 'Aprovar',
            onConfirm: doApprove
        });
    } else {
        if (await window.showConfirmModal(`Deseja aprovar a OS #${protocol}?`)) {
            doApprove();
        }
    }
};

window.bloquearOSAdmin = async function(osId) {
    const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.osController ? window.osController.chamadosList : []) || []);
    const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
    const protocol = item ? item.protocolo : osId;

    const doBlock = async (justification) => {
        try {
            if (item) {
                item.status = 'Bloqueada';
                item.rawStatus = 'Bloqueada';
                item.normalizedStatus = 'bloqueada';
                if (item._originalModel) {
                    item._originalModel.rawStatus = 'Bloqueada';
                    item._originalModel.normalizedStatus = 'bloqueada';
                }
            }
            const repo = new window.ChamadosRepository();
            await repo.updateStatus(protocol || osId, 'Bloqueada', justification);
            if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
            
            await window.reloadActiveViewAfterStatusChange(true);
        } catch(err) {
            window.showAlertModal('Erro ao bloquear a Ordem de Serviço: ' + (err.message || err));
        }
    };

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title: 'Bloquear Ordem de Serviço',
            message: `Deseja temporariamente bloquear a Ordem de Serviço <strong class="text-on-surface font-bold">#${protocol}</strong>?<br>Ela ficará oculta para o manutentor até ser liberada.`,
            icon: 'lock',
            iconBgClass: 'bg-amber-100 text-amber-800',
            confirmBtnClass: 'bg-amber-600 hover:bg-amber-700 text-white',
            confirmText: 'Bloquear OS',
            showJustification: true,
            requireJustification: false,
            onConfirm: doBlock
        });
    } else {
        if (await window.showConfirmModal(`Deseja bloquear a OS #${protocol}?`)) {
            doBlock();
        }
    }
};

window.liberarOSBloqueadaAdmin = async function(osId) {
    const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.osController ? window.osController.chamadosList : []) || []);
    const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
    const protocol = item ? item.protocolo : osId;

    const doRelease = async () => {
        try {
            if (item) {
                const nowDate = new Date();
                item.status = 'Aberta';
                item.rawStatus = 'Aberta';
                item.normalizedStatus = 'aberto';
                item.dataLiberacao = nowDate;
                if (item.rawRow) item.rawRow.data_liberacao = nowDate.toISOString();
                if (item._originalModel) {
                    item._originalModel.rawStatus = 'Aberta';
                    item._originalModel.normalizedStatus = 'aberto';
                    item._originalModel.dataLiberacao = nowDate;
                }
            }
            const motivoAnt = (item && (item.motivoAprovacao || item.rawRow?.motivo_aprovacao)) ? String(item.motivoAprovacao || item.rawRow?.motivo_aprovacao).trim() : '';
            const justLog = motivoAnt ? `Motivo anterior do bloqueio: "${motivoAnt}"` : '';
            const repo = new window.ChamadosRepository();
            await repo.updateStatus(protocol || osId, 'Aberta', justLog);
            if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
            
            await window.reloadActiveViewAfterStatusChange(true);
        } catch(err) {
            window.showAlertModal('Erro ao liberar a Ordem de Serviço: ' + (err.message || err));
        }
    };

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title: 'Liberar Ordem de Serviço',
            message: `Deseja liberar a Ordem de Serviço <strong class="text-on-surface font-bold">#${protocol}</strong> para a empresa manutentora?<br>Seu status mudará para <strong class="text-emerald-700 font-bold">Em aberto</strong> e a data de liberação será registrada para contagem de prazos e medições.`,
            icon: 'lock_open',
            iconBgClass: 'bg-emerald-100 text-emerald-700',
            confirmBtnClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
            confirmText: 'Liberar OS',
            onConfirm: doRelease
        });
    } else {
        if (await window.showConfirmModal(`Deseja liberar a OS #${protocol}?`)) {
            doRelease();
        }
    }
};

if (typeof window.abrirFotosReaberturaOS !== 'function') {
    window.abrirFotosReaberturaOS = function(protocolo, idx = 0) {
        const key = String(protocolo || '').trim();
        const cache = window._fotosReaberturaModalCache || {};
        const fotos = cache[key] || [];
        if (!fotos.length) return;
        if (typeof window.abrirGaleriaFotosModal === 'function') {
            window.abrirGaleriaFotosModal(fotos, idx, 'Provas da Reabertura — OS #' + key);
        } else if (fotos[idx] && fotos[idx].url) {
            window.open(fotos[idx].url, '_blank');
        }
    };
}

window.reabrirOSAdmin = async function(osId) {
    const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.medicaoController ? window.medicaoController.chamadosList : null) || (window.osController ? window.osController.chamadosList : null) || []);
    const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
    const protocol = item ? item.protocolo : osId;
    const isCancelada = item && item.normalizedStatus === 'cancelada';
    const isConcluida = item && item.normalizedStatus === 'concluida';
    const isRejeitada = item && item.normalizedStatus === 'rejeitada';

    let actionTitle = 'Reabrir Ordem de Serviço';
    if (isCancelada) actionTitle = 'Reabrir OS Cancelada';
    else if (isConcluida) actionTitle = 'Reabrir OS Concluída';
    else if (isRejeitada) actionTitle = 'Reabrir OS Rejeitada';

    const doReopen = async (justification, dateOption = 'atualizar', selectedFiles = [], setProgressText = null) => {
        try {
            let urlsFotos = [];
            if (selectedFiles && selectedFiles.length > 0) {
                if (!window.cloudinaryService || typeof window.cloudinaryService.uploadProvasReabertura !== 'function') {
                    throw new Error('Serviço de upload de imagens indisponível.');
                }
                urlsFotos = await window.cloudinaryService.uploadProvasReabertura(
                    protocol || osId,
                    selectedFiles,
                    (atual, total) => {
                        if (typeof setProgressText === 'function') {
                            setProgressText(`Enviando foto ${atual}/${total}...`);
                        }
                    }
                );
                urlsFotos = Array.isArray(urlsFotos) ? urlsFotos.filter(Boolean) : [];
            }
            if (typeof setProgressText === 'function') setProgressText('Reabrindo OS...');

            const updateDate = (dateOption !== 'manter');
            const repo = new window.ChamadosRepository();
            await repo.updateStatus(protocol || osId, 'Aberta', justification, updateDate, { fotosReabertura: urlsFotos });

            if (item) {
                item.status = 'Aberta';
                item.rawStatus = 'Aberta';
                item.normalizedStatus = 'aberto';
                item.dataConclusao = null;
                item.motivoAprovacao = '';
                item.justificativaStatus = justification;
                item.fotosReabertura = urlsFotos;
                if (updateDate) {
                    const nowDate = new Date();
                    const nowIso = nowDate.toISOString();
                    item.dataLiberacao = nowDate;
                    if (item.rawRow) item.rawRow.data_liberacao = nowIso;
                }
                if (item.rawRow) {
                    item.rawRow.motivo_aprovacao = '';
                    item.rawRow.data_conclusao = null;
                    item.rawRow.data_fechamento = null;
                    item.rawRow.justificativa_status = justification;
                    item.rawRow.fotos_reabertura = urlsFotos;
                }
                if (item.raw) {
                    item.raw.justificativa_status = justification;
                    item.raw.fotos_reabertura = urlsFotos;
                }
                if (item._originalModel) {
                    item._originalModel.rawStatus = 'Aberta';
                    item._originalModel.normalizedStatus = 'aberto';
                    item._originalModel.dataConclusao = null;
                    item._originalModel.motivoAprovacao = '';
                    item._originalModel.justificativaStatus = justification;
                    item._originalModel.fotosReabertura = urlsFotos;
                    if (updateDate) {
                        item._originalModel.dataLiberacao = new Date();
                    }
                }
            }
            if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
            
            await window.reloadActiveViewAfterStatusChange(true);
        } catch(err) {
            if (typeof window.showAlertModal === 'function') {
                window.showAlertModal('Erro ao reabrir a Ordem de Serviço: ' + (err.message || err));
            }
            throw err;
        }
    };

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title: actionTitle,
            message: `Deseja realmente reabrir a Ordem de Serviço <strong class="text-on-surface font-bold">#${protocol}</strong>?<br>Seu status voltará para <strong class="text-emerald-700 font-bold">Em aberto</strong>.`,
            icon: 'undo',
            iconBgClass: 'bg-secondary-fixed text-secondary',
            confirmBtnClass: 'bg-secondary hover:bg-secondary-container text-on-secondary',
            confirmText: 'Reabrir OS',
            showJustification: true,
            requireJustification: true,
            showDateOption: true,
            showImageUpload: true,
            onConfirm: doReopen
        });
    } else {
        let just = null;
        while (just === null || just.trim() === '') {
            just = await window.showPromptModal(`Justificativa obrigatória para reabrir a OS #${protocol}:`);
            if (just === null) return;
        }
        const updateDateChoice = await window.showConfirmModal('Deseja atualizar a data de abertura para a data de hoje?\n\n[OK] Sim, atualizar data\n[Cancelar] Não, manter data original');
        await doReopen(just.trim(), updateDateChoice ? 'atualizar' : 'manter').catch(() => {});
    }
};

window.alterarPrioridadeOS = async function(osId, targetPriority = 'Urgente') {
    const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.osController ? window.osController.chamadosList : []) || []);
    const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
    const protocol = item ? item.protocolo : osId;
    const isTargetUrgente = (targetPriority === 'Urgente');

    const doPrioritize = async () => {
        try {
            // 1. Atualização otimista na memória para reflexão instantânea na UI
            if (item) {
                item.prioridade = targetPriority;
                if (item._originalModel) item._originalModel.prioridade = targetPriority;
            }
            if (window.dadosOSsAbertasCache) {
                const rawObj = window.dadosOSsAbertasCache.find(o => String(o.protocolo || "").toUpperCase() === String(protocol).toUpperCase() || String(o.id || "") === String(osId));
                if (rawObj) {
                    rawObj.prioridade = targetPriority;
                    if (rawObj._originalModel) rawObj._originalModel.prioridade = targetPriority;
                }
            }
            if (window.chamadosListCache) {
                const modelObj = window.chamadosListCache.find(o => String(o.protocolo || "").toUpperCase() === String(protocol).toUpperCase() || String(o.id || "") === String(osId));
                if (modelObj) {
                    modelObj.prioridade = targetPriority;
                }
            }

            // 2. Re-renderização instantânea dos marcadores no mapa (se na página de Mapa)
            if (typeof window.renderizarMapaOSs === 'function' && typeof window.obterListaFiltradaPorStatus === 'function' && window.dadosOSsAbertasCache) {
                const statusFiltro = window.filtroStatusAtual || 'todas';
                const filtradas = window.obterListaFiltradaPorStatus(window.dadosOSsAbertasCache, statusFiltro);
                window.renderizarMapaOSs(filtradas);
            }

            if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
            
            const repo = new window.ChamadosRepository();
            await repo.updatePriority(protocol || osId, targetPriority);
            
            await window.reloadActiveViewAfterStatusChange(true);
        } catch(err) {
            window.showAlertModal('Erro ao atualizar prioridade: ' + (err.message || err));
        }
    };

    const title = isTargetUrgente ? 'Priorizar para Urgente' : 'Retornar para Normal';
    const message = isTargetUrgente
        ? `Deseja alterar a prioridade da Ordem de Serviço <strong class="text-on-surface font-bold">#${protocol}</strong> para <strong class="text-amber-600 font-bold">URGENTE</strong>?`
        : `Deseja retornar a prioridade da Ordem de Serviço <strong class="text-on-surface font-bold">#${protocol}</strong> para <strong class="text-emerald-700 font-bold">NORMAL</strong>?`;
    const icon = isTargetUrgente ? 'warning' : 'restart_alt';
    const iconBgClass = isTargetUrgente ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700';
    const confirmBtnClass = isTargetUrgente ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'bg-emerald-600 hover:bg-emerald-700 text-white';
    const confirmText = isTargetUrgente ? 'Definir como Urgente' : 'Retornar para Normal';

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title,
            message,
            icon,
            iconBgClass,
            confirmBtnClass,
            confirmText,
            onConfirm: doPrioritize,
            showJustification: false
        });
    } else {
        if (await window.showConfirmModal(`Deseja alterar a prioridade da OS #${protocol} para ${targetPriority.toUpperCase()}?`)) {
            doPrioritize();
        }
    }
};

window.priorizarOSUrgente = function(osId) {
    window.alterarPrioridadeOS(osId, 'Urgente');
};

window.rejeitarOSManutentor = async function(osId) {
    const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.osController ? window.osController.chamadosList : []) || []);
    const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
    const protocol = item ? item.protocolo : osId;

    const doReject = async (justification) => {
        try {
            const repo = new window.ChamadosRepository();
            await repo.updateStatus(protocol || osId, 'Rejeitada', justification);
            if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
            
            await window.reloadActiveViewAfterStatusChange(true);
        } catch(err) {
            window.showAlertModal('Erro ao rejeitar a Ordem de Serviço: ' + (err.message || err));
        }
    };

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title: 'Rejeitar Ordem de Serviço',
            message: `Deseja realmente rejeitar a Ordem de Serviço do protocolo <strong class="text-on-surface font-bold">#${protocol}</strong>?<br>Esta ação alterará o status da OS para <strong class="text-rose-700 font-bold">Rejeitada</strong>.`,
            icon: 'thumb_down',
            iconBgClass: 'bg-rose-100 text-rose-700',
            confirmBtnClass: 'bg-rose-600 hover:bg-rose-700 text-white',
            confirmText: 'Rejeitar OS',
            requireJustification: true,
            onConfirm: doReject
        });
    } else {
        let just = null;
        while (just === null || just.trim() === '') {
            just = await window.showPromptModal(`Justificativa obrigatória para rejeitar a OS #${protocol}:`);
            if (just === null) return; // User cancelled prompt
        }
        doReject(just.trim());
    }
};

window.cancelarOSAdmin = async function(osId) {
    const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.osController ? window.osController.chamadosList : []) || []);
    const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
    const protocol = item ? item.protocolo : osId;

    const doCancel = async (justification) => {
        try {
            const repo = new window.ChamadosRepository();
            await repo.updateStatus(protocol || osId, 'Cancelada', justification);
            if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
            
            await window.reloadActiveViewAfterStatusChange(true);
        } catch(err) {
            window.showAlertModal('Erro ao cancelar a Ordem de Serviço: ' + (err.message || err));
        }
    };

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title: 'Cancelar Ordem de Serviço',
            message: `Deseja realmente cancelar a Ordem de Serviço <strong class="text-on-surface font-bold">#${protocol}</strong>?<br>Esta ação alterará o status da OS para <strong class="text-rose-700 font-bold">Cancelada</strong>.`,
            icon: 'block',
            iconBgClass: 'bg-rose-100 text-rose-700',
            confirmBtnClass: 'bg-rose-600 hover:bg-rose-700 text-white',
            confirmText: 'Cancelar OS',
            requireJustification: true,
            onConfirm: doCancel
        });
    } else {
        let just = null;
        while (just === null || just.trim() === '') {
            just = await window.showPromptModal(`Justificativa obrigatória para cancelar a OS #${protocol}:`);
            if (just === null) return; // User cancelled prompt
        }
        doCancel(just.trim());
    }
};

// Helper global para expandir/recolher pontos extras na tabela
window.toggleInlinePoints = function(btn, extraCount, event) {
    if (event) event.stopPropagation();
    const container = btn.closest('td');
    if (!container) return;
    const extraPoints = container.querySelector('.extra-points');
    const btnText = btn.querySelector('.btn-text');
    const btnIcon = btn.querySelector('.btn-icon');

    if (extraPoints) {
        const isHidden = extraPoints.classList.contains('hidden');
        if (isHidden) {
            extraPoints.classList.remove('hidden');
            extraPoints.classList.add('flex');
            if (btnText) btnText.textContent = 'Recolher';
            if (btnIcon) btnIcon.textContent = 'expand_less';
        } else {
            extraPoints.classList.add('hidden');
            extraPoints.classList.remove('flex');
            if (btnText) btnText.textContent = `+${extraCount}`;
            if (btnIcon) btnIcon.textContent = 'expand_more';
        }
    }
};

// Global helper to toggle user profile dropdown menu
window.toggleUserDropdown = function(event) {
    if (event) event.stopPropagation();
    const dropdown = document.getElementById('user-profile-dropdown');
    if (dropdown) {
        dropdown.classList.toggle('hidden');
    }
};

// Close user dropdown when clicking anywhere outside
document.addEventListener('click', (e) => {
    const container = document.getElementById('user-menu-container');
    const dropdown = document.getElementById('user-profile-dropdown');
    if (dropdown && container && !container.contains(e.target)) {
        dropdown.classList.add('hidden');
    }
});

// Global helper para desconsiderar ou reconsiderar uma sessão de trabalho de praça
window.alternarDesconsiderarSessao = async function(osId, numeroSessao, desconsiderar) {
    const _listChk = (window.chamadosListCache || (window.osController ? window.osController.chamadosList : []) || []);
    const _itemChk = _listChk.find(c => String(c.protocolo || '').toUpperCase() === String(osId || '').toUpperCase() || String(c.id || '') === String(osId));
    if (_itemChk && _itemChk.travadaPagamento) {
        if (typeof window.showAlertModal === 'function') window.showAlertModal('Esta OS está travada permanentemente após pagamento da medição e não permite alterar sessões.');
        return;
    }
    if (!desconsiderar) {
        let isAdmin = false;
        try {
            if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
                const r = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
                if (r === 'admin') isAdmin = true;
            }
            if (!isAdmin && window.usuarioLogadoSupabase) {
                const r = String(window.usuarioLogadoSupabase.role || window.usuarioLogadoSupabase.cargo || '').toLowerCase();
                if (r.includes('admin') || r.includes('gestor') || r.includes('supervisor')) isAdmin = true;
            }
            if (!isAdmin && String(localStorage.getItem('user_role') || '').toLowerCase().includes('admin')) {
                isAdmin = true;
            }
        } catch (e) {}

        if (!isAdmin) {
            if (typeof window.showNotificationModal === 'function') {
                window.showNotificationModal({
                    title: 'Acesso Restrito',
                    message: 'Apenas usuários administradores possuem permissão para reconsiderar uma sessão de atendimento.',
                    icon: 'lock',
                    iconBgClass: 'bg-rose-100 text-rose-700'
                });
            } else {
                window.showAlertModal('Acesso Restrito: Apenas administradores possuem permissão para reconsiderar uma sessão.');
            }
            return;
        }
    }

    const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.osController ? window.osController.chamadosList : []) || []);
    let item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
    const protocol = item ? (item.protocolo || osId) : osId;

    const tituloConfirma = desconsiderar ? 'Desconsiderar Sessão' : 'Reconsiderar Sessão';
    const msgConfirma = desconsiderar 
        ? `Deseja realmente desconsiderar a <strong class="text-on-surface font-bold">Sessão #${numeroSessao}</strong> da OS <strong class="font-mono font-bold">#${protocol}</strong>?<br>Ela deixará de somar horas de eletricista e materiais na medição.`
        : `Deseja restabelecer a <strong class="text-on-surface font-bold">Sessão #${numeroSessao}</strong> da OS <strong class="font-mono font-bold">#${protocol}</strong>?<br>Ela voltará a ser computada normalmente na medição.`;

    const executarAcao = async (motivoJustificativa = '') => {
        try {
            const service = new window.ChamadosService();
            const path = (window.location.pathname || '').toLowerCase();
            const origemTela = path.includes('auditoria') ? 'Auditoria' : 'Painel';

            await service.alternarDesconsiderarSessao(protocol, numeroSessao, desconsiderar, motivoJustificativa, origemTela);

            // Recarrega a OS atualizada diretamente via fetchById para garantir o modelo enriquecido completo
            const repo = new window.ChamadosRepository();
            const freshRow = await repo.fetchById(protocol);

            let updatedItem = null;
            if (freshRow) {
                const ModelClass = window.ChamadoModel;
                updatedItem = (freshRow instanceof ModelClass) 
                    ? freshRow 
                    : (ModelClass && typeof ModelClass.fromRow === 'function' ? ModelClass.fromRow(freshRow) : (ModelClass ? new ModelClass(freshRow) : freshRow));
                updatedItem._isEnriched = true;
            }

            // Atualiza o item em todas as referências e listas em memória
            const updateInMemory = (targetList) => {
                if (!Array.isArray(targetList)) return;
                const idx = targetList.findIndex(o => o && (String(o.protocolo || "").toUpperCase() === String(protocol).toUpperCase() || String(o.id || "") === String(protocol)));
                if (idx >= 0) {
                    if (updatedItem) {
                        targetList[idx] = updatedItem;
                    } else {
                        const obj = targetList[idx];
                        let sessoes = obj.historicoSessoes || obj.historico_sessoes;
                        if (typeof sessoes === 'string') {
                            try { sessoes = JSON.parse(sessoes); } catch(e) {}
                        }
                        if (Array.isArray(sessoes)) {
                            sessoes.forEach(s => {
                                if (parseInt(s.numero, 10) === parseInt(numeroSessao, 10)) {
                                    s.desconsiderada = Boolean(desconsiderar);
                                    s.desconsiderada_em = desconsiderar ? new Date().toISOString() : null;
                                    s.motivo_desconsideracao = desconsiderar ? (motivoJustificativa || null) : null;
                                }
                            });
                            obj.historicoSessoes = sessoes;
                            obj.historico_sessoes = sessoes;
                        }
                    }
                }
            };

            [
                window.chamadosListCache,
                window.dadosOSsAbertasCache,
                window.osController?.chamadosList,
                window.osController?.chamadosList,
                window.osController?.concludedList,
                window.osController?.pracaServicesList
            ].forEach(l => updateInMemory(l));

            const finalItem = updatedItem || item;

            // Re-renderiza o modal de detalhes ativo instantaneamente
            const container = document.getElementById('detalheModalConteudo');
            if (container && finalItem) {
                const isAuditoria = path.includes('auditoria') || !!document.getElementById('tabelaChamadosAuditoria');
                const ctrl = window.osController;
                if (ctrl && typeof ctrl.buildDetalhesOSModalHtml === 'function') {
                    container.innerHTML = ctrl.buildDetalhesOSModalHtml(finalItem);
                }
            }

            // Notificação visual de sucesso
            const msgSucesso = `Sessão #${numeroSessao} ${desconsiderar ? 'desconsiderada' : 'reconsiderada'} com sucesso!`;
            if (window.osController && typeof window.osController.showSuccessToast === 'function') {
                window.osController.showSuccessToast(msgSucesso);
            } else if (window.osController && typeof window.osController.showSuccessToast === 'function') {
                window.osController.showSuccessToast(msgSucesso);
            } else {
                const toast = document.createElement('div');
                toast.className = 'fixed bottom-5 right-5 z-[99999] px-4 py-2.5 rounded-xl bg-primary-container text-on-primary text-xs font-semibold shadow-2xl flex items-center gap-2 border border-outline/40 animate-bounce';
                toast.innerHTML = `<span class="material-symbols-outlined text-[18px] text-emerald-400">check_circle</span><span>${msgSucesso}</span>`;
                document.body.appendChild(toast);
                setTimeout(() => toast.remove(), 3000);
            }
        } catch (err) {
            console.error('❌ Erro ao alternar status da sessão:', err);
            window.showAlertModal('Erro ao atualizar sessão: ' + (err.message || err));
        }
    };

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title: tituloConfirma,
            message: msgConfirma,
            icon: desconsiderar ? 'block' : 'undo',
            iconBgClass: desconsiderar ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700',
            confirmBtnClass: desconsiderar ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-emerald-600 hover:bg-emerald-700 text-white',
            confirmText: desconsiderar ? 'Sim, Desconsiderar' : 'Sim, Reconsiderar',
            showJustification: Boolean(desconsiderar),
            requireJustification: Boolean(desconsiderar), // Justificativa obrigatória ao desconsiderar
            onConfirm: (justification) => executarAcao(justification)
        });
    } else {
        if (await window.showConfirmModal(`${tituloConfirma}\n\n${desconsiderar ? `Deseja desconsiderar a Sessão #${numeroSessao}?` : `Deseja reconsiderar a Sessão #${numeroSessao}?`}`)) {
            let motivo = '';
            if (desconsiderar) {
                motivo = await window.showPromptModal('Informe a justificativa (Obrigatória):');
                if (!motivo || !motivo.trim()) {
                    window.showAlertModal('A justificativa é obrigatória para desconsiderar a sessão.');
                    return;
                }
            }
            executarAcao(motivo);
        }
    }
};

// Global helper para desconsiderar ou reconsiderar um fechamento de OS (tabela fechamentos_os)
window.alternarDesconsiderarFechamento = async function(fechamentoId, osId, numeroFechamento, desconsiderar) {
    const _listChk = (window.chamadosListCache || (window.osController ? window.osController.chamadosList : []) || []);
    const _itemChk = _listChk.find(c => String(c.protocolo || '').toUpperCase() === String(osId || '').toUpperCase() || String(c.id || '') === String(osId));
    if (_itemChk && _itemChk.travadaPagamento) {
        if (typeof window.showAlertModal === 'function') window.showAlertModal('Esta OS está travada permanentemente após pagamento da medição e não permite alterar fechamentos.');
        return;
    }
    if (!desconsiderar) {
        let isAdmin = false;
        try {
            if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
                const r = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
                if (r === 'admin') isAdmin = true;
            }
            if (!isAdmin && window.usuarioLogadoSupabase) {
                const r = String(window.usuarioLogadoSupabase.role || window.usuarioLogadoSupabase.cargo || '').toLowerCase();
                if (r.includes('admin') || r.includes('gestor') || r.includes('supervisor')) isAdmin = true;
            }
            if (!isAdmin && String(localStorage.getItem('user_role') || '').toLowerCase().includes('admin')) {
                isAdmin = true;
            }
        } catch (e) {}

        if (!isAdmin) {
            if (typeof window.showNotificationModal === 'function') {
                window.showNotificationModal({
                    title: 'Acesso Restrito',
                    message: 'Apenas usuários administradores possuem permissão para reconsiderar um fechamento de atendimento.',
                    icon: 'lock',
                    iconBgClass: 'bg-rose-100 text-rose-700'
                });
            } else {
                window.showAlertModal('Acesso Restrito: Apenas administradores possuem permissão para reconsiderar um fechamento.');
            }
            return;
        }
    }

    const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.osController ? window.osController.chamadosList : []) || []);
    let item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
    const protocol = item ? (item.protocolo || osId) : osId;

    const tituloConfirma = desconsiderar ? 'Desconsiderar Fechamento' : 'Reconsiderar Fechamento';
    const msgConfirma = desconsiderar 
        ? `Deseja realmente desconsiderar o <strong class="text-on-surface font-bold">Fechamento #${numeroFechamento}</strong> da OS <strong class="font-mono font-bold">#${protocol}</strong>?<br>Os materiais deste fechamento deixarão de ser computados na medição contratual.`
        : `Deseja restabelecer o <strong class="text-on-surface font-bold">Fechamento #${numeroFechamento}</strong> da OS <strong class="font-mono font-bold">#${protocol}</strong>?<br>Ele voltará a ser computado normalmente na medição.`;

    const executarAcao = async (motivoJustificativa = '') => {
        try {
            const service = new window.ChamadosService();
            const path = (window.location.pathname || '').toLowerCase();
            const origemTela = path.includes('auditoria') ? 'Auditoria' : 'Painel';

            await service.alternarDesconsiderarFechamento(fechamentoId, protocol, numeroFechamento, desconsiderar, motivoJustificativa, origemTela);

            // Recarrega a OS atualizada diretamente via fetchById
            const repo = new window.ChamadosRepository();
            const freshRow = await repo.fetchById(protocol);

            let updatedItem = null;
            if (freshRow) {
                const ModelClass = window.ChamadoModel;
                updatedItem = (freshRow instanceof ModelClass) 
                    ? freshRow 
                    : (ModelClass && typeof ModelClass.fromRow === 'function' ? ModelClass.fromRow(freshRow) : (ModelClass ? new ModelClass(freshRow) : freshRow));
                updatedItem._isEnriched = true;
            }

            // Atualiza o item em todas as referências e listas em memória
            const updateInMemory = (targetList) => {
                if (!Array.isArray(targetList)) return;
                const idx = targetList.findIndex(o => o && (String(o.protocolo || "").toUpperCase() === String(protocol).toUpperCase() || String(o.id || "") === String(protocol)));
                if (idx >= 0) {
                    if (updatedItem) {
                        targetList[idx] = updatedItem;
                    } else {
                        const obj = targetList[idx];
                        if (obj && obj.fechamentos_os && Array.isArray(obj.fechamentos_os)) {
                            obj.fechamentos_os.forEach(f => {
                                if (String(f.id) === String(fechamentoId)) {
                                    f.desconsiderado = Boolean(desconsiderar);
                                    f.desconsiderado_em = desconsiderar ? new Date().toISOString() : null;
                                    f.desconsiderado_por = desconsiderar ? (window.AuthGuard?.getUsuarioAtual?.() || localStorage.getItem('usuario_nome') || 'Administrador') : null;
                                    f.motivo_desconsideracao = desconsiderar ? (motivoJustificativa || null) : null;
                                }
                            });
                        }
                    }
                }
            };

            [
                window.chamadosListCache,
                window.dadosOSsAbertasCache,
                window.osController?.chamadosList,
                window.osController?.chamadosList,
                window.osController?.concludedList,
                window.osController?.pracaServicesList
            ].forEach(l => updateInMemory(l));

            const finalItem = updatedItem || item;

            // Se o controller de medição estiver instanciado, recalcula imediatamente
            if (window.medicaoController && typeof window.medicaoController.processarECalcular === 'function') {
                try {
                    window.medicaoController.processarECalcular();
                    if (typeof window.medicaoController.renderMedicaoMensal === 'function') {
                        window.medicaoController.renderMedicaoMensal();
                    }
                } catch(e) {
                    console.warn('⚠️ Falha ao atualizar Medição após alterar fechamento:', e);
                }
            }

            // Re-renderiza o modal de detalhes ativo instantaneamente
            const container = document.getElementById('detalheModalConteudo');
            if (container && finalItem) {
                const isAuditoria = path.includes('auditoria') || !!document.getElementById('tabelaChamadosAuditoria');
                const ctrl = window.osController;
                if (ctrl && typeof ctrl.buildDetalhesOSModalHtml === 'function') {
                    container.innerHTML = ctrl.buildDetalhesOSModalHtml(finalItem);
                }
            }

            // Notificação visual de sucesso
            const msgSucesso = `Fechamento #${numeroFechamento} ${desconsiderar ? 'desconsiderado' : 'reconsiderado'} com sucesso!`;
            if (window.osController && typeof window.osController.showSuccessToast === 'function') {
                window.osController.showSuccessToast(msgSucesso);
            } else if (window.osController && typeof window.osController.showSuccessToast === 'function') {
                window.osController.showSuccessToast(msgSucesso);
            } else {
                const toast = document.createElement('div');
                toast.className = 'fixed bottom-5 right-5 z-[99999] px-4 py-2.5 rounded-xl bg-primary-container text-on-primary text-xs font-semibold shadow-2xl flex items-center gap-2 border border-outline/40 animate-bounce';
                toast.innerHTML = `<span class="material-symbols-outlined text-[18px] text-emerald-400">check_circle</span><span>${msgSucesso}</span>`;
                document.body.appendChild(toast);
                setTimeout(() => toast.remove(), 3000);
            }
        } catch (err) {
            console.error('❌ Erro ao alternar status do fechamento:', err);
            window.showAlertModal('Erro ao atualizar fechamento: ' + (err.message || err));
        }
    };

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title: tituloConfirma,
            message: msgConfirma,
            icon: desconsiderar ? 'block' : 'undo',
            iconBgClass: desconsiderar ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700',
            confirmBtnClass: desconsiderar ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-emerald-600 hover:bg-emerald-700 text-white',
            confirmText: desconsiderar ? 'Sim, Desconsiderar' : 'Sim, Reconsiderar',
            showJustification: Boolean(desconsiderar),
            requireJustification: Boolean(desconsiderar), // Justificativa obrigatória ao desconsiderar
            onConfirm: (justification) => executarAcao(justification)
        });
    } else {
        if (await window.showConfirmModal(`${tituloConfirma}\n\n${desconsiderar ? `Deseja desconsiderar o Fechamento #${numeroFechamento}?` : `Deseja reconsiderar o Fechamento #${numeroFechamento}?`}`)) {
            let motivo = '';
            if (desconsiderar) {
                motivo = await window.showPromptModal('Informe a justificativa (Obrigatória):');
                if (!motivo || !motivo.trim()) {
                    window.showAlertModal('A justificativa é obrigatória para desconsiderar o fechamento.');
                    return;
                }
            }
            executarAcao(motivo);
        }
    }
};

window.confirmarAuditoriaModal = async function(idOrProtocol) {
    if (window.isCurrentUserManutentor && window.isCurrentUserManutentor()) {
        window.showAlertModal('Ação não permitida para o perfil Manutentor.');
        return;
    }
    if (!idOrProtocol || !window.osController) return;

    try {
        await window.osController.concluirAuditoria(idOrProtocol);

        // Atualiza badge de auditoria no topo do modal se estiver aberto
        const elAuditBadge = document.getElementById('detalheModalAuditBadge');
        if (elAuditBadge) {
            elAuditBadge.innerText = 'Auditoria Concluída';
            elAuditBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300';
        }

        // Re-renderiza o corpo do modal com o novo estado in-memory (sem fetch adicional)
        const cleanVal = String(idOrProtocol).replace(/^#/, '').trim().toUpperCase();
        const list = window.osController.chamadosList || window.chamadosListCache || [];
        const item = list.find(c => {
            const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
            const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === cleanVal || cid === cleanVal;
        });

        if (item) {
            const container = document.getElementById('detalheModalConteudo');
            if (container) {
                container.innerHTML = window.osController.buildDetalhesOSModalHtml(item);
                window.osController.carregarLogsNoModal(item.protocolo);
                window.osController.setupGlobalAuditTooltip();
            }
        }

        // Sincroniza a linha correspondente na tabela da página se presente
        const rowSelector = `tr[data-id="${item?.id || cleanVal}"], tr[data-id="${item?.protocolo || cleanVal}"], tr[data-protocolo="${item?.protocolo || cleanVal}"]`;
        const row = document.querySelector(rowSelector) || Array.from(document.querySelectorAll('#os-table tbody tr')).find(r => {
            const rId = String(r.getAttribute('data-id') || '').replace(/^#/, '').trim().toUpperCase();
            return rId === cleanVal;
        });

        if (row) {
            row.classList.add('opacity-70', 'transition-opacity', 'duration-300');
            row.setAttribute('data-completed', 'true');
            const actionCell = row.cells[row.cells.length - 1];
            const actionContainer = actionCell ? (actionCell.querySelector('.action-buttons') || actionCell) : null;
            if (typeof window.renderDesfazerBtn === 'function') {
                window.renderDesfazerBtn(actionContainer);
            }
        }

        // Re-aplica filtros combinados da tabela (ex: se o filtro ativo for apenas "Pendentes", a linha será ocultada imediatamente)
        if (typeof window.applyCombinedFilters === 'function') {
            window.applyCombinedFilters();
        }
        if (typeof window.updateAuditActionButtons === 'function') {
            window.updateAuditActionButtons();
        }

        if (typeof window.showToast === 'function') {
            window.showToast('Auditoria confirmada com sucesso!', 'success');
        }
    } catch (err) {
        console.error('❌ [Auditoria] Erro ao confirmar auditoria:', err);
        window.showAlertModal('Erro ao confirmar auditoria: ' + (err.message || err));
    }
};

window.desfazerAuditoriaModal = async function(idOrProtocol) {
    if (window.isCurrentUserManutentor && window.isCurrentUserManutentor()) {
        window.showAlertModal('Ação não permitida para o perfil Manutentor.');
        return;
    }
    if (!idOrProtocol || !window.osController) return;

    const cleanVal = String(idOrProtocol).replace(/^#/, '').trim().toUpperCase();

    const executar = async () => {
        try {
            await window.osController.desfazerAuditoria(idOrProtocol);

            // Atualiza badge de auditoria no topo do modal
            const elAuditBadge = document.getElementById('detalheModalAuditBadge');
            if (elAuditBadge) {
                elAuditBadge.innerText = 'Auditoria Pendente';
                elAuditBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-300';
            }

            // Re-renderiza o corpo do modal com o novo estado in-memory (sem fetch adicional)
            const list = window.osController.chamadosList || window.chamadosListCache || [];
            const item = list.find(c => {
                const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
                const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
                return p === cleanVal || cid === cleanVal;
            });

            if (item) {
                const container = document.getElementById('detalheModalConteudo');
                if (container) {
                    container.innerHTML = window.osController.buildDetalhesOSModalHtml(item);
                    window.osController.carregarLogsNoModal(item.protocolo);
                    window.osController.setupGlobalAuditTooltip();
                }
            }

            // Sincroniza a linha correspondente na tabela da página se presente
            const rowSelector = `tr[data-id="${item?.id || cleanVal}"], tr[data-id="${item?.protocolo || cleanVal}"], tr[data-protocolo="${item?.protocolo || cleanVal}"]`;
            const row = document.querySelector(rowSelector) || Array.from(document.querySelectorAll('#os-table tbody tr')).find(r => {
                const rId = String(r.getAttribute('data-id') || '').replace(/^#/, '').trim().toUpperCase();
                return rId === cleanVal;
            });

            if (row) {
                row.classList.remove('opacity-70');
                row.setAttribute('data-completed', 'false');
                const actionCell = row.cells[row.cells.length - 1];
                const actionContainer = actionCell ? (actionCell.querySelector('.action-buttons') || actionCell) : null;
                if (typeof window.renderConcluirBtn === 'function') {
                    window.renderConcluirBtn(actionContainer);
                }
            }

            // Re-aplica filtros combinados da tabela
            if (typeof window.applyCombinedFilters === 'function') {
                window.applyCombinedFilters();
            }
            if (typeof window.updateAuditActionButtons === 'function') {
                window.updateAuditActionButtons();
            }

            if (typeof window.showToast === 'function') {
                window.showToast('Conclusão da auditoria desfeita.', 'info');
            }
        } catch (err) {
            console.error('❌ [Auditoria] Erro ao desfazer auditoria:', err);
            window.showAlertModal('Erro ao desfazer auditoria: ' + (err.message || err));
        }
    };

    if (typeof window.showConfirmModal === 'function') {
        window.showConfirmModal({
            title: 'Desfazer Conclusão',
            message: 'Tem certeza que deseja desfazer a conclusão desta auditoria e reabrir os apontamentos?',
            icon: 'undo',
            iconBgClass: 'bg-amber-500/10 text-amber-600',
            confirmBtnClass: 'bg-amber-600 text-white hover:bg-amber-700',
            confirmText: 'Sim, Desfazer',
            onConfirm: () => {
                if (typeof window.closeConfirmModal === 'function') window.closeConfirmModal();
                executar();
            }
        });
    } else {
        if (await window.showConfirmModal('Tem certeza que deseja desfazer a conclusão desta auditoria e reabrir os apontamentos?')) {
            executar();
        }
    }
};

// Exposição global única
window.OSController = OSController;

async function bootOSController() {
    if (!window.osController) {
        window.osController = new window.OSController();
    }

    const ctx = window.osController.detectPageContext();

    if (window.AuthGuard) {
        const authData = await window.AuthGuard.requireAuth();
        if (!authData) return;

        const currentPage = window.AuthGuard.getCurrentPageName();
        const role = window.AuthGuard.getUserRole(authData.user, authData.profile);
        window.osController.userRole = role;

        let isAllowed = true;
        if (currentPage === 'painel') {
            isAllowed = (role === 'admin');
        } else if (currentPage === 'painel - manutentor' || currentPage === 'painel-manutentor') {
            isAllowed = (role === 'manutentor' || role === 'admin');
        } else if (currentPage === 'auditoria') {
            isAllowed = (role === 'admin' || role === 'manutentor');
        }

        if (!isAllowed) {
            const redirectUrl = window.AuthGuard.getRedirectUrlForUser(authData);
            const redirectPageName = window.AuthGuard.getCurrentPageName(redirectUrl);
            if (redirectPageName !== currentPage) {
                try { if (document.documentElement) document.documentElement.style.display = 'none'; } catch (e) {}
                window.location.href = redirectUrl;
                return;
            }
        }

        // Bind user profile info to header dropdown
        if (authData.profile || authData.user) {
            const profile = authData.profile || {};
            const user = authData.user || {};
            const nameEl = document.getElementById('dropdown-user-name');
            const emailEl = document.getElementById('dropdown-user-email');
            const roleEl = document.getElementById('dropdown-user-role');
            if (nameEl) nameEl.textContent = profile.nome || user.email?.split('@')[0] || 'Administrador';
            if (emailEl) emailEl.textContent = profile.email || user.email || '';
            if (roleEl) roleEl.textContent = (role || 'admin').toUpperCase();
        }
    }

    if (ctx === 'painel' || ctx === 'auditoria') {
        await window.osController.init();
    } else {
        window.osController.setupGlobalAuditTooltip();
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootOSController);
} else {
    bootOSController();
}
})();
