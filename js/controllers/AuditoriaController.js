(function() {
    if (window.AuditoriaController) return;

class AuditoriaController {
    constructor() {
        this.service = (window.ChamadosService && typeof window.ChamadosService === 'function') ? new window.ChamadosService() : null;
        this.chamadosList = [];
        this.concludedList = [];
        this.userRole = '';

        // Estado da Paginação Remota da Tabela de Serviços Concluídos (Viário)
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
        this._itemsByIdMap = new Map();
    }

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

    setSmartSearchState(smartState) {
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

    /**
     * Initializes the controller on DOM ready
     */
    async init() {
        console.log('🚀 [AuditoriaController] Inicializando controlador de Auditoria com Supabase...');
        if (window.AuthGuard) {
            const authData = await window.AuthGuard.requireAuth();
            if (!authData) return;
            const role = window.AuthGuard.getUserRole(authData.user, authData.profile);
            this.userRole = role;
            if (role !== 'admin' && role !== 'manutentor') {
                const redirectUrl = window.AuthGuard.getRedirectUrlForUser(authData);
                try { if (document.documentElement) document.documentElement.style.display = 'none'; } catch(e) {}
                window.location.href = redirectUrl;
                return;
            }
        }
        this.syncHeaderTooltips();
        this.bindEvents();
        await this.loadData();

        // Se for perfil manutentor (ou admin), garante sincronização imediata do gerenciador de colunas e botões de ação
        if (typeof window.initAuditColumnsManager === 'function') {
            window.initAuditColumnsManager();
        }
        if (typeof window.updateAuditActionButtons === 'function') {
            window.updateAuditActionButtons();
        }
    }

    /**
     * Sincroniza os tooltips dos cabeçalhos da tabela de auditoria a partir de ChamadoModel.AUDIT_RULES
     */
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

    /**
     * Setups a single global fixed tooltip for audit cards and table headers to avoid overflow clipping
     */
    setupGlobalAuditTooltip() {
        const getOrCreatePopover = () => {
            let popover = document.getElementById('audit-global-popover');
            if (!popover) {
                popover = document.createElement('div');
                popover.id = 'audit-global-popover';
                popover.style.cssText = 'position: fixed; display: none; padding: 12px 16px; background-color: #0f172a; color: #ffffff; font-size: 11px; border-radius: 12px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5), 0 8px 10px -6px rgba(0,0,0,0.5); border: 1px solid #334155; max-width: 480px; width: max-content; z-index: 99999999; pointer-events: none; opacity: 0; transition: opacity 0.15s ease; text-align: left;';
                popover.innerHTML = `
                    <div style="font-weight: 700; color: #fbbf24; margin-bottom: 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;">Aponta SIM quando:</div>
                    <div id="audit-global-popover-text" style="line-height: 1.45; font-size: 11.5px; font-weight: 400; color: #e2e8f0;"></div>
                `;
                document.body.appendChild(popover);
            }
            return popover;
        };

        getOrCreatePopover();

        if (window._globalAuditTooltipBound) return;
        window._globalAuditTooltipBound = true;

        let activeTarget = null;

        const showTooltip = (target) => {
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
            const popoverTitle = popover.querySelector('div:first-child');
            const popoverText = popover.querySelector('#audit-global-popover-text');
            if (!popoverText) return;

            if (popoverTitle) {
                popoverTitle.textContent = customTitle;
            }

            activeTarget = target;
            popoverText.innerHTML = explicacao;

            // Se for material ou conteúdo rico com blocos, permite maior largura lateral (até 520px)
            const isMaterialOrRich = explicacao.includes('Materiais Utilizados') || customTitle.includes('Material');
            if (isMaterialOrRich) {
                popover.style.maxWidth = 'min(540px, 92vw)';
                popover.style.minWidth = '380px';
            } else if (explicacao.includes('<div')) {
                popover.style.maxWidth = 'min(420px, 90vw)';
                popover.style.minWidth = '300px';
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
            const card = e.target.closest('[data-audit-explicacao], [data-audit-html-b64]');
            if (card) {
                showTooltip(card);
            } else if (activeTarget) {
                hideTooltip();
            }
        });

        document.addEventListener('mouseout', (e) => {
            const card = e.target.closest('[data-audit-explicacao], [data-audit-html-b64]');
            if (card && e.relatedTarget && !card.contains(e.relatedTarget)) {
                hideTooltip();
            }
        });

        window.addEventListener('scroll', hideTooltip, true);
    }

    /**
     * Binds general event listeners for search and refresh
     */
    bindEvents() {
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

    /**
     * Loads audit data from Supabase view vw_auditoria_chamados and base table
     */
    async loadData() {
        try {
            // Garante pré-carregamento das configurações para aplicar a whitelist nos modelos
            if (window.ConfiguracoesService && typeof window.ConfiguracoesService.obterConfiguracoes === 'function') {
                try {
                    await window.ConfiguracoesService.obterConfiguracoes();
                } catch(eCfg) {
                    console.warn('[AuditoriaController] Falha ao pré-carregar configurações de whitelist:', eCfg);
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

            // Calcula se cada plaqueta dos fechamentos foi reparada nos 30 dias anteriores
            this.processarReincidencias30Dias(this.concludedList);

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

            console.log(`✅ [AuditoriaController] ${this.concludedList.length} OSs concluídas encontradas. (${this.pracaServicesList.length} Praças, ${this.emergenciaServicesList.length} Emergenciais, ${this.viariaConcludedList.length} Viárias Concluídas, ${this.auditDivergentList.length} com divergências 'S')`);

            this.updateKPIs(this.concludedList);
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
            console.error('❌ [AuditoriaController] Erro ao carregar dados de auditoria:', err);
        }
    }

    /**
     * Analisa cada OS concluída e seus pontos/fechamentos para identificar se alguma plaqueta reparada
     * já foi reparada em outra OS nos 30 dias anteriores à data de fechamento da própria OS.
     * @param {Array} concludedList Lista de OSs concluídas
     */
    processarReincidencias30Dias(concludedList = []) {
        if (!Array.isArray(concludedList) || concludedList.length === 0) return;

        // Garante lista de OSs únicas por id/protocolo para evitar duplicidades caso a lista tenha itens repetidos
        const uniqueMap = new Map();
        concludedList.forEach(c => {
            if (!c) return;
            const key = String(c.protocolo || c.id || '').replace(/^#/, '').trim().toUpperCase();
            if (key) {
                // Prefere manter a versão mais completa/enriquecida
                if (!uniqueMap.has(key) || c._isEnriched) {
                    uniqueMap.set(key, c);
                }
            }
        });
        const osList = Array.from(uniqueMap.values());

        const isPlaquetaValida = (val) => {
            if (!val || typeof val !== 'string') return false;
            const clean = val.trim().toUpperCase();
            if (!clean || clean === '---' || clean === 'NULL' || clean === 'UNDEFINED' || clean === 'NÃO INFORMADA' || clean === 'NAO INFORMADA') return false;
            if (clean.includes('FOTOS') || clean.includes('COMPLEMENTAR')) return false;
            return true;
        };

        const extrairPlaquetasReparadasOS = (item) => {
            const plaquetas = new Set();

            // 1. Plaquetas dos fechamentos (fechamentosList / fechamentos_os)
            if (item.fechamentosList && Array.isArray(item.fechamentosList)) {
                item.fechamentosList.forEach(f => {
                    if (f.desconsiderado) return;
                    const pts = f.pontos || f.fotos;
                    if (Array.isArray(pts)) {
                        pts.forEach(p => {
                            if (p && typeof p === 'object') {
                                const plq = p.plaqueta || p.plaqueta_final;
                                if (isPlaquetaValida(plq)) plaquetas.add(String(plq).trim().toUpperCase());
                            }
                        });
                    }
                });
            }

            // 2. Plaquetas dos pontos finais detalhados (pontosDetalhados / rawPontosFinal)
            if (item.pontosDetalhados && Array.isArray(item.pontosDetalhados)) {
                item.pontosDetalhados.forEach(p => {
                    const plq = p.plaquetaFinal;
                    if (isPlaquetaValida(plq)) plaquetas.add(String(plq).trim().toUpperCase());
                });
            }

            // 3. Fallback: plaquetaFinal da OS
            if (isPlaquetaValida(item.plaquetaFinal)) {
                plaquetas.add(String(item.plaquetaFinal).trim().toUpperCase());
            }

            return Array.from(plaquetas);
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

        // Extrai todas as ocorrências de plaquetas reparadas com suas respectivas datas e referências de OS
        const registrosPorPlaqueta = new Map();

        osList.forEach(item => {
            const ts = getTimestampOS(item);
            if (!ts) return;

            const plaquetas = extrairPlaquetasReparadasOS(item);
            plaquetas.forEach(plq => {
                if (!registrosPorPlaqueta.has(plq)) {
                    registrosPorPlaqueta.set(plq, []);
                }
                const lista = registrosPorPlaqueta.get(plq);
                const protLimpo = String(item.protocolo || item.id || '').replace(/^#/, '').trim().toUpperCase();
                // Evita inserir a mesma OS mais de uma vez no histórico da mesma plaqueta
                if (!lista.some(r => String(r.protocolo || '').replace(/^#/, '').trim().toUpperCase() === protLimpo)) {
                    lista.push({
                        timestamp: ts,
                        protocolo: String(item.protocolo || item.id || '').trim(),
                        dataStr: item.formattedDateConclusaoShort || (item.dataConclusao ? new Date(item.dataConclusao).toLocaleDateString('pt-BR') : ''),
                        os: item
                    });
                }
            });
        });

        // Ordena cada histórico por timestamp ascendente
        registrosPorPlaqueta.forEach(lista => {
            lista.sort((a, b) => a.timestamp - b.timestamp);
        });

        const MS_30_DIAS = 30 * 24 * 60 * 60 * 1000;

        // Para cada OS, verifica se alguma de suas plaquetas foi reparada em outra OS no intervalo de 30 dias anteriores
        osList.forEach(item => {
            const tsAtual = getTimestampOS(item);
            const plaquetasItem = extrairPlaquetasReparadasOS(item);
            const meuProt = String(item.protocolo || item.id || '').replace(/^#/, '').trim().toUpperCase();

            let reincidente = false;
            const reincidenciasEncontradas = [];
            const vistos = new Set();

            if (tsAtual > 0 && plaquetasItem.length > 0) {
                for (const plq of plaquetasItem) {
                    const historico = registrosPorPlaqueta.get(plq) || [];
                    for (const anterior of historico) {
                        const protAnterior = String(anterior.protocolo || '').replace(/^#/, '').trim().toUpperCase();
                        // Deve ser outra OS (protocolo diferente)
                        if (protAnterior === meuProt) continue;

                        const chaveUnica = `${plq}_${protAnterior}`;
                        if (vistos.has(chaveUnica)) continue;

                        const diffMs = tsAtual - anterior.timestamp;
                        // O reparo anterior ocorreu antes da OS atual (diffMs > 0) e em até 30 dias (<= 30 dias)
                        if (diffMs > 0 && diffMs <= MS_30_DIAS) {
                            vistos.add(chaveUnica);
                            reincidente = true;
                            const diasAtras = Math.max(1, Math.round(diffMs / (24 * 60 * 60 * 1000)));
                            reincidenciasEncontradas.push({
                                plaqueta: plq,
                                protocoloAnterior: anterior.protocolo,
                                dataAnterior: anterior.dataStr,
                                diasAtras: diasAtras
                            });
                        }
                    }
                }
            }

            item._isReincidencia30d = reincidente;
            item._reincidencia30dInfo = reincidenciasEncontradas.length > 0 ? reincidenciasEncontradas : null;
        });
    }

    /**
     * Updates KPI metric cards with real data calculations for concluded OSs
     */
    updateKPIs(auditList = []) {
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
                    <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80">
                        <span class="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">${iniLabel}:</span>
                        <span class="font-medium text-amber-200 break-words">${esc(iniVal || 'Não informado')}</span>
                    </div>
                    <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80">
                        <span class="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">${finLabel}:</span>
                        <span class="font-medium text-emerald-300 break-words">${esc(finVal || 'Não informado')}</span>
                    </div>
                    ${extraNote ? `<div class="text-[10.5px] text-slate-300 italic pt-0.5">${extraNote}</div>` : ''}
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
                            <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80">
                                <span class="text-[10px] uppercase font-bold text-rose-400 block mb-0.5">Distância Medida:</span>
                                <span class="font-bold text-amber-300 text-xs">${esc(distTxt)}</span>
                            </div>
                            <div class="p-1 rounded bg-slate-800/60 text-[10px] text-slate-300">
                                Limite permitido: <strong>100 metros</strong> entre a abertura e a realização do serviço.
                            </div>
                        </div>
                    `;

                case 4: // Plaqueta Próxima
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80">
                                <span class="text-[10px] uppercase font-bold text-amber-400 block mb-0.5">Proximidade Detectada:</span>
                                <span class="text-slate-200">Existe outra plaqueta cadastrada a <strong>menos de 20 metros</strong> desta localização.</span>
                            </div>
                        </div>
                    `;

                case 5: // Plaqueta Problemática
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80">
                                <span class="text-[10px] uppercase font-bold text-rose-400 block mb-0.5">Plaqueta: ${esc(item.plaquetaFinal || item.plaquetaInicial || 'Não informada')}</span>
                                <span class="text-slate-200">Consta duplicada ou possui histórico recorrente recente na base.</span>
                            </div>
                        </div>
                    `;

                case 6: // Anexo Plaqueta Divergente
                    const ocrTxt = item.textoAuditoriaOCR ? `Texto IA detectado: "${esc(item.textoAuditoriaOCR)}"` : '';
                    return makeCompareHtml('Plaqueta Informada', item.plaquetaFinal || item.plaquetaInicial, 'Foto / Evidência', ocrTxt || 'Incompatível com a plaqueta informada', 'A imagem anexada da plaqueta divergiu da informação digitada.');

                case 7: // Anexo Faltante
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80">
                                <span class="text-[10px] uppercase font-bold text-amber-400 block mb-0.5">Evidências Pendentes:</span>
                                <span class="text-slate-200">Algum dos anexos obrigatórios (panorâmica, antes ou depois) não foi enviado.</span>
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
                            <div class="p-1 rounded bg-slate-800/60 text-[10px] text-slate-300">
                                Praça Pública: materiais e componentes autorizados conforme catálogo, sem limitação unitária por ponto.
                            </div>
                        `;
                    } else {
                        rodapeHtml = `
                            <div class="p-1 rounded bg-slate-800/60 text-[10px] text-slate-300">
                                Regra OS Viária: apenas materiais autorizados na Whitelist contratual e respeitando os tetos configurados para <strong>${numPtsReparados} ${numPtsReparados > 1 ? 'pontos' : 'ponto'}</strong>.
                            </div>
                        `;
                    }

                    return `
                        <div class="flex flex-col gap-1.5 text-[11px] leading-tight">
                            <div class="p-2 rounded bg-slate-800/90 border border-slate-700/80 flex items-center justify-between">
                                <span class="text-[10px] uppercase font-bold text-slate-400">Pontos Reparados:</span>
                                <span class="px-2 py-0.5 rounded font-bold text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                    ${numPtsReparados} ${numPtsReparados > 1 ? 'pontos' : 'ponto'}
                                </span>
                            </div>

                            <div class="p-2 rounded bg-slate-800/90 border border-slate-700/80">
                                <span class="text-[10px] uppercase font-bold text-slate-400 block mb-1">Materiais Utilizados:</span>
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
                            <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80">
                                <span class="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Problema Encontrado:</span>
                                <span class="font-medium text-rose-300 break-words">${esc(item.problemaEncontrado || 'Não informado')}</span>
                            </div>
                            <div class="text-[10px] text-slate-300">Necessita de intervenção da concessionária externa (CPFL).</div>
                        </div>
                    `;

                case 10: // Reincidência 30d
                    const infoList = item.reincidencia30dInfo || [];
                    const itemsHtml = infoList.map(r => `
                        <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80 mb-1 last:mb-0">
                            <div class="flex items-center justify-between gap-1 mb-0.5">
                                <span class="text-[10px] uppercase font-bold text-rose-400">Plaqueta: ${esc(r.plaqueta)}</span>
                                <span class="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">${r.diasAtras}d atrás</span>
                            </div>
                            <div class="text-slate-300 text-[10.5px]">OS Anterior: <strong>${esc(r.protocoloAnterior)}</strong> (${esc(r.dataAnterior || 'Data não informada')})</div>
                        </div>
                    `).join('');

                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="text-[10px] uppercase font-bold text-amber-400 mb-0.5">Reincidência em Menos de 30 Dias:</div>
                            ${itemsHtml || '<div class="p-1.5 rounded bg-slate-800/90 text-slate-300">Plaqueta reparada recentemente em outra OS.</div>'}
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
                    const motivoRej = item.motivoAprovacao || item.motivo_rejeicao || item.motivo || 'Motivo não informado';
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80">
                                <span class="text-[10px] uppercase font-bold text-rose-400 block mb-0.5">Status: Rejeitada / Recusada</span>
                                <span class="text-slate-200">Motivo: <strong>${esc(motivoRej)}</strong></span>
                            </div>
                            <div class="text-[10px] text-slate-300">Esta OS foi rejeitada e requer avaliação detalhada em auditoria.</div>
                        </div>
                    `;

                case 13: // Sessão > 6h (Exclusivo Praças)
                    const sessoesExcedentes = item.sessoesAcima6hInfo || [];
                    const sessoesDetalhesHtml = sessoesExcedentes.map(s => {
                        const durH = (s.duracao_minutos / 60).toFixed(1);
                        return `
                            <div class="p-1 rounded bg-slate-800/80 border border-slate-700/60 flex items-center justify-between text-[10.5px]">
                                <span>Sessão #${s.numero || 1} (${s.inicioStr || 'Início'} às ${s.fimStr || 'Fim'})</span>
                                <strong class="text-rose-400 font-bold">${durH}h (${s.duracao_minutos} min)</strong>
                            </div>
                        `;
                    }).join('');
                    return `
                        <div class="flex flex-col gap-1 text-[11px] leading-tight">
                            <div class="p-1.5 rounded bg-slate-800/90 border border-slate-700/80">
                                <span class="text-[10px] uppercase font-bold text-amber-400 block mb-0.5">Alerta de Duração de Sessão</span>
                                <div class="text-slate-200">Esta praça possui <strong>${sessoesExcedentes.length} sessão(ões)</strong> com duração superior a 6 horas contínuas.</div>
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
                            <button class="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600 hover:text-amber-700 transition-colors cursor-pointer" onclick="window.auditoriaController?.corrigirPlaquetaOS('${item.protocolo || item.id}', event)" title="Corrigir Plaqueta / Coordenada / Poste">
                                <span class="material-symbols-outlined text-[18px]">edit_location_alt</span>
                            </button>
                            ${isCompleted ? `
                            <button class="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors btn-uncomplete cursor-pointer" onclick="desfazerAuditoria(this, event)" title="Desfazer Auditoria">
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
    }

    /**
     * Renders Completed Services Table rows using Finalization/Conclusao data
     */
    /**
     * Carrega serviços concluídos (viário) de forma paginada do Supabase sem limitação de 45 dias
     */
    async loadCompletedTablePaged(page = 1) {
        if (!this.service || typeof this.service.getCompletedViariaChamadosPaged !== 'function') {
            console.warn('⚠️ [AuditoriaController] getCompletedViariaChamadosPaged não disponível');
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
            console.error('❌ [AuditoriaController] Erro ao carregar página de serviços concluídos:', err);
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
            <div class="flex flex-wrap items-center justify-between gap-3 w-full px-4 py-3 bg-surface-container-low/50 border-t border-outline-variant rounded-b-lg">
                <div class="flex items-center gap-3 text-xs text-on-surface-variant">
                    <span>Exibindo <strong>${startIdx}–${endIdx}</strong> de <strong>${total.toLocaleString('pt-BR')}</strong> OSs concluídas</span>
                    <span class="text-outline-variant">•</span>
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

                <div class="flex items-center gap-1.5">
                    <button type="button" onclick="window.irParaPaginaServicosConcluidos(${page - 1})" ${page <= 1 ? 'disabled' : ''} class="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-outline-variant/60 bg-surface-container-high hover:bg-secondary/15 hover:text-secondary disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer" title="Página Anterior">
                        <span class="material-symbols-outlined text-[15px]">chevron_left</span>
                        <span>Anterior</span>
                    </button>
                    <div class="flex items-center gap-1">
                        ${paginationButtonsHtml}
                    </div>
                    <button type="button" onclick="window.irParaPaginaServicosConcluidos(${page + 1})" ${page >= totalPages ? 'disabled' : ''} class="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-outline-variant/60 bg-surface-container-high hover:bg-secondary/15 hover:text-secondary disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer" title="Próxima Página">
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
                <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11.5px] font-medium bg-slate-100/90 text-slate-700 border border-slate-200/60 w-full min-w-0" title="${mat}">
                    <span class="material-symbols-outlined text-[13px] text-slate-400 flex-shrink-0">build</span>
                    <span class="truncate">${mat}</span>
                </div>
            `).join('');

            materialsDisplayHtml = `
                <div class="flex flex-col gap-1 w-full text-left">
                    <div class="flex items-center gap-1.5 min-w-0 w-full">
                        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100/90 text-slate-800 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.04)] min-w-0 flex-1" title="${firstMat}">
                            <span class="material-symbols-outlined text-[15px] text-slate-500 flex-shrink-0">inventory_2</span>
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
                <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100/90 text-slate-800 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.04)] max-w-full" title="${singleMat}">
                    <span class="material-symbols-outlined text-[15px] text-slate-500 flex-shrink-0">inventory_2</span>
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

        let problemBgColor = 'bg-[#f3f4f6] text-[#374151]';
        if (probLower.includes('queimada') || probLower.includes('apagada') || probLower.includes('intermitente') || probLower.includes('sem luz')) {
            problemBgColor = 'bg-[#fef3c7] text-[#92400e]';
        } else if (probLower.includes('acesa')) {
            problemBgColor = 'bg-[#dbeafe] text-[#1e40af]';
        } else if (probLower.includes('quebrada') || probLower.includes('braço') || probLower.includes('braco') || probLower.includes('danificada')) {
            problemBgColor = 'bg-[#ffedd5] text-[#9a3412]';
        } else if (probLower.includes('nenhum')) {
            problemBgColor = 'bg-[#d1fae5] text-[#065f46]';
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
                <button onclick="window.abrirMapaPonto('${item.id}', ${c.index !== undefined ? c.index : idx + 1}, event)" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-slate-100/90 text-slate-800 hover:text-secondary border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-secondary/40 transition-all cursor-pointer min-w-0 w-full text-left" title="Abrir Ponto #${(c.index !== undefined ? c.index : idx + 1) + 1} no mapa Mapbox">
                    <span class="material-symbols-outlined text-[15px] text-secondary flex-shrink-0">location_on</span>
                    <span class="truncate font-semibold">${c.lat}, ${c.lng}</span>
                </button>
            `).join('');

            coordsDisplayHtml = `
                <div class="flex flex-col gap-1 w-full text-left">
                    <div class="flex items-center gap-1.5 min-w-0 w-full">
                        <button onclick="window.abrirMapaPonto('${item.id}', ${firstCoord.index || 0}, event)" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-slate-100/90 text-slate-800 hover:text-secondary border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-secondary/40 transition-all cursor-pointer min-w-0 flex-1 text-left" title="Clique para abrir no mapa Mapbox">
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
                <button onclick="window.abrirMapaPonto('${item.id}', 0, event)" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-slate-100/90 text-slate-800 hover:text-secondary border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-secondary/40 transition-all cursor-pointer min-w-0 max-w-full text-left" title="Clique para abrir no mapa Mapbox">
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
                <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-primary bg-slate-100/90 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.04)] w-full min-w-0" title="${plq}">
                    <span class="material-symbols-outlined text-[15px] text-primary/70 flex-shrink-0">tag</span>
                    <span class="truncate">${plq}</span>
                </div>
            `).join('');

            col2TdHtml = `
                <td class="py-3 px-4 align-middle">
                    <div class="flex flex-col gap-1 w-full text-left">
                        <div class="flex items-center gap-1.5 min-w-0 w-full">
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-primary bg-slate-100/90 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.04)] min-w-0 flex-1" title="${firstPlq}">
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
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-primary bg-slate-100/90 border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.04)] max-w-full" title="${col2Text}">
                        <span class="material-symbols-outlined text-[15px] text-primary/70 flex-shrink-0">tag</span>
                        <span class="truncate">${col2Text}</span>
                    </span>
                </td>
            `;
        }

        // Protocol Cell
        const protocolTdHtml = `<td class="py-3 px-4 font-medium text-on-surface whitespace-nowrap truncate align-middle">${item.protocolo}</td>`;

        // Status Badge for Praça Services
        let statusBadgeClass = 'bg-slate-100 text-slate-700 border border-slate-300';
        if (item.normalizedStatus === 'aberto') statusBadgeClass = 'bg-sky-100 text-sky-800 border border-sky-300';
        if (item.normalizedStatus === 'bloqueada') statusBadgeClass = 'bg-amber-100 text-amber-900 border border-amber-300 font-bold';
        if (item.normalizedStatus === 'em_andamento') statusBadgeClass = 'bg-amber-100 text-amber-800 border border-amber-300';
        if (item.statusBadgeLabel === 'Iniciado') statusBadgeClass = 'bg-blue-100 text-blue-800 border border-blue-300';
        if (item.normalizedStatus === 'concluida') statusBadgeClass = 'bg-[#dcfce7] text-[#166534]';
        if (item.normalizedStatus === 'cancelada') statusBadgeClass = 'bg-slate-200 text-slate-700';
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
            console.warn('⛔ [AuditoriaController] Ação não permitida para o perfil Manutentor.');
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

        const targetId = (item && item.id) ? item.id : idOrProtocol;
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

        const targetId = (item && item.id) ? item.id : idOrProtocol;
        return await this.service.changeAuditoriaStatus(targetId, 'Pendente');
    }

    /**
     * Abre a Ordem de Serviço selecionada no modal para edição
     */
    async abrirEdicaoOS(idOrItem, event) {
        if (event && typeof event.stopPropagation === 'function') {
            event.stopPropagation();
        }
        if (typeof window.fecharDetalhesOSModal === 'function') {
            window.fecharDetalhesOSModal();
        }
        const modalDet = document.getElementById('modalDetalhesOSAuditoria');
        if (modalDet) modalDet.classList.add('hidden');

        if (window.painelController && typeof window.painelController.abrirEdicaoOS === 'function') {
            return window.painelController.abrirEdicaoOS(idOrItem, event);
        }

        let item = null;
        if (idOrItem && typeof idOrItem === 'object') {
            item = idOrItem;
        } else {
            const cleanId = String(idOrItem || '').replace(/^#/, '').trim().toUpperCase();
            item = (this.chamadosList || []).find(c => {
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
                    console.warn('⚠️ [AuditoriaController] Erro ao buscar OS para edição:', err);
                }
            }
        }

        if (item && typeof window.abrirModalEditarOS === 'function') {
            window.abrirModalEditarOS(item);
        } else if (typeof window.abrirModalEditarOS === 'function' && idOrItem) {
            window.abrirModalEditarOS(typeof idOrItem === 'object' ? idOrItem : { id: idOrItem, protocolo: idOrItem });
        }
    }

    async corrigirPlaquetaOS(protocolo, event) {
        if (event) event.stopPropagation();
        if (this.isManutentorUser()) {
            console.warn('⛔ [AuditoriaController] Correção de plaqueta permitida apenas para administradores.');
            return;
        }
        if (typeof window.abrirModalCorrigirPlaquetaOS !== 'function' || !window.__CORRIGIR_PLAQUETA_OS_V2__) {
            await new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = 'js/utils/corrigirPlaquetaOS.js?v=6';
                s.onload = resolve;
                s.onerror = reject;
                document.head.appendChild(s);
            });
        }
        if (typeof window.abrirModalCorrigirPlaquetaOS === 'function') {
            window.abrirModalCorrigirPlaquetaOS(protocolo, async () => {
                if (typeof this.loadData === 'function') await this.loadData();
                const modalDetalhes = document.getElementById('modal-detalhes-os');
                if (modalDetalhes && !modalDetalhes.classList.contains('hidden') && typeof this.abrirDetalhesOSModal === 'function') {
                    this.abrirDetalhesOSModal(protocolo);
                }
            });
        }
    }

    /**
     * Exibe o modal de detalhes completos da Ordem de Serviço selecionada
     */
    async abrirDetalhesOSModal(id) {
        if (!id) return;
        const cleanId = String(id || '').replace(/^#/, '').trim();
        const upperClean = cleanId.toUpperCase();

        const list = this.chamadosList || window.chamadosListCache || [];
        let item = list.find(c => {
            const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
            const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === upperClean || cid === upperClean;
        });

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

                        const ModelClass = window.ChamadoModel;
                        const fullItem = (fullRow instanceof ModelClass) ? fullRow : (ModelClass && typeof ModelClass.fromRow === 'function' ? ModelClass.fromRow(fullRow) : (ModelClass ? new ModelClass(fullRow) : fullRow));
                        fullItem._isEnriched = true;

                        // Preserva ou recalcula a auditoria de reincidência de 30 dias
                        if (prevReincidente !== undefined) {
                            fullItem._isReincidencia30d = prevReincidente;
                            fullItem._reincidencia30dInfo = prevReincidenteInfo;
                        }
                        if (typeof this.processarReincidencias30Dias === 'function') {
                            const sourceList = (this.chamadosList && this.chamadosList.length > 0) ? this.chamadosList : (window.chamadosListCache || []);
                            this.processarReincidencias30Dias([fullItem, ...sourceList]);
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
                        if (this.concludedList && Array.isArray(this.concludedList)) {
                            const idx = this.concludedList.findIndex(c => {
                                const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
                                const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
                                return p === upperClean || cid === upperClean;
                            });
                            if (idx >= 0) this.concludedList[idx] = fullItem;
                        }
                        if (this.viariaConcludedList && Array.isArray(this.viariaConcludedList)) {
                            const idx = this.viariaConcludedList.findIndex(c => {
                                const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
                                const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
                                return p === upperClean || cid === upperClean;
                            });
                            if (idx >= 0) this.viariaConcludedList[idx] = fullItem;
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
                console.warn('⚠️ [AuditoriaController] Erro ao buscar detalhes da OS sob demanda via fetchById:', errRemoto);
            }
        }
        
        if (!item && window.ChamadoModel) {
            // Fallback com mock realista de coordenadas para teste de audit em linhas estáticas
            const isDivergenteTest = String(cleanId).includes('004') || String(cleanId).includes('270726');
            item = new window.ChamadoModel({
                id: cleanId,
                protocolo: cleanId,
                status: 'Concluída',
                data_abertura: '2023-08-09T10:00:00Z',
                data_conclusao: '2023-08-09T14:30:00Z',
                municipe_nome: 'Munícipe (Linha Estática)',
                operador: 'Sistema',
                prioridade: 'Normal',
                problema_inicial: 'Lâmpada queimada',
                problema_encontrado: isDivergenteTest ? 'Braço de iluminação danificado' : 'Lâmpada queimada',
                plaqueta_inicial: 'P-10492',
                plaqueta_final: isDivergenteTest ? 'P-10499' : 'P-10492',
                coordenada_inicial: '-21.980500, -46.791200',
                coordenada_reparo: isDivergenteTest ? '-21.982200, -46.793100' : '-21.980850, -46.791520',
                endereco: 'Av. Principal, 500',
                materiais: '',
                status_auditoria: 'Concluída'
            });
        }
        if (!item) return;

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
            const dAb = item.dataAbertura ? (item.dataAbertura instanceof Date ? item.dataAbertura : new Date(item.dataAbertura)) : null;
            const dLib = item.dataLiberacao ? (item.dataLiberacao instanceof Date ? item.dataLiberacao : new Date(item.dataLiberacao)) : null;
            const dataAb = (dAb && !isNaN(dAb.getTime())) ? dAb.toLocaleDateString('pt-BR') : '--/--/----';
            const dataLib = (dLib && !isNaN(dLib.getTime())) ? dLib.toLocaleDateString('pt-BR') : 'Aguardando';
            const dataConc = item.dataConclusao ? item.dataConclusao.toLocaleDateString('pt-BR') : 'Em aberto';
            const prorrogText = item.diasProrrogados > 0 ? ` (+${item.diasProrrogados}d prorrogado)` : '';
            const datasText = (dLib && item.hasHorarioAberturaLiberacaoDistinto)
                ? `Abertura: ${dataAb} | Liberada p/ empresa: ${dataLib}`
                : (!dLib ? `Abertura: ${dataAb} | Liberada p/ empresa: Aguardando` : `Abertura/Liberação: ${dataAb}`);
            elSub.innerText = `${datasText} | Conclusão: ${dataConc}${prorrogText}`;
        }

        const elStatusBadge = document.getElementById('detalheModalStatusBadge');
        if (elStatusBadge) {
            elStatusBadge.innerText = item.statusBadgeLabel;
            const stNorm = item.normalizedStatus;
            if (stNorm === 'concluida') {
                elStatusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#dcfce7] text-[#166534]';
            } else if (stNorm === 'cancelada') {
                elStatusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-700';
            } else if (stNorm === 'bloqueada') {
                elStatusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300';
            } else {
                elStatusBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-error-container text-on-error-container';
            }
        }

        const elAuditBadge = document.getElementById('detalheModalAuditBadge');
        if (elAuditBadge) {
            const isAudConc = item.isAuditoriaConcluida;
            elAuditBadge.innerText = isAudConc ? 'Auditoria Concluída' : 'Auditoria Pendente';
            elAuditBadge.className = isAudConc 
                ? 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300'
                : 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-300';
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
                    <div class="p-2.5 rounded-lg bg-surface-container-lowest border border-indigo-200/80 space-y-1.5 shadow-2xs text-[11px]">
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
                        <div class="text-on-surface font-semibold">${tipoLabel} — ${pr.motivo || 'Motivo não informado'}</div>
                        ${pr.justificativa ? `<div class="text-on-surface-variant bg-surface-container-low/70 p-2 rounded border border-outline-variant/30 leading-relaxed">${pr.justificativa}</div>` : ''}
                        ${pr.observacao_gestor ? `<div class="text-[10.5px] p-2 rounded bg-slate-50 border border-slate-200/80 text-slate-700"><b>Decisão do Gestor:</b> ${pr.observacao_gestor}</div>` : ''}
                        ${fotosHtml}
                        <div class="flex items-center justify-between flex-wrap gap-1 text-[10px] text-on-surface-variant/80 pt-1 border-t border-slate-100">
                            <span>👤 <b>Solicitante:</b> ${nomeSolic}</span>
                            ${nomeAprov ? `<span>✅ <b>Gestor:</b> ${nomeAprov}${dataDecidido ? ` (${dataDecidido})` : ''}</span>` : ''}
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

            const mapAcaoBadge = {
                'CRIACAO': 'bg-blue-100 text-blue-800 border-blue-300',
                'ALTERACAO_STATUS': 'bg-purple-100 text-purple-800 border-purple-300',
                'ALTERACAO_PRIORIDADE': 'bg-amber-100 text-amber-800 border-amber-300',
                'ALTERACAO_MATERIAL': 'bg-indigo-100 text-indigo-800 border-indigo-300',
                'FINALIZACAO': 'bg-emerald-100 text-emerald-800 border-emerald-300',
                'CANCELAMENTO': 'bg-rose-100 text-rose-800 border-rose-300',
                'REABERTURA': 'bg-cyan-100 text-cyan-800 border-cyan-300',
                'AUDITORIA': 'bg-indigo-100 text-indigo-800 border-indigo-300',
                'OBSERVACAO': 'bg-amber-100 text-amber-900 border-amber-300'
            };

            const parseAndFormatMaterialsLog = (dataVal) => {
                if (!dataVal) return [];
                let mat = dataVal;
                if (typeof dataVal === 'object' && dataVal !== null) {
                    if (dataVal.materiais !== undefined && dataVal.materiais !== null) {
                        mat = dataVal.materiais;
                    } else if (dataVal.material_utilizado !== undefined && dataVal.material_utilizado !== null) {
                        mat = dataVal.material_utilizado;
                    }
                }
                if (window.ChamadoModel && typeof window.ChamadoModel.parseMaterialsList === 'function') {
                    return window.ChamadoModel.parseMaterialsList(mat);
                }
                if (typeof mat === 'string') {
                    const trimmed = mat.trim();
                    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                        try { mat = JSON.parse(trimmed); } catch(e) { mat = [trimmed]; }
                    } else if (trimmed) {
                        mat = [trimmed];
                    } else {
                        mat = [];
                    }
                }
                if (!Array.isArray(mat)) {
                    mat = mat ? [mat] : [];
                }
                return mat.map(item => {
                    if (!item) return '';
                    if (typeof item === 'string') return item;
                    if (typeof item === 'object') {
                        const name = item.nome || item.material || item.descricao || item.item || JSON.stringify(item);
                        const qtd = item.qtd || item.quantidade || item.qtd_utilizada || item.qtdUtilizada;
                        return (qtd && parseInt(qtd, 10) > 1) ? `${name} (x${qtd})` : name;
                    }
                    return String(item);
                }).filter(Boolean);
            };

            listEl.innerHTML = prorrogacoesHtml + logs.map(log => {
                const dataStr = log.created_at ? new Date(log.created_at).toLocaleString('pt-BR') : 'Data n/d';
                const badgeCls = mapAcaoBadge[log.tipo_acao] || 'bg-slate-100 text-slate-800 border-slate-300';
                const userStr = log.usuario_nome || log.usuario_email || 'Sistema / Anônimo';
                const origStr = log.origem_tela ? ` • Tela: ${log.origem_tela}` : '';

                let diffHtml = '';
                const hasAnteriores = log.dados_anteriores !== null && log.dados_anteriores !== undefined;
                const hasNovos = log.dados_novos !== null && log.dados_novos !== undefined;

                if (log.tipo_acao === 'ALTERACAO_MATERIAL' || (hasAnteriores && (log.dados_anteriores?.materiais !== undefined || log.dados_anteriores?.material_utilizado !== undefined)) || (hasNovos && (log.dados_novos?.materiais !== undefined || log.dados_novos?.material_utilizado !== undefined))) {
                    const listAnt = parseAndFormatMaterialsLog(log.dados_anteriores);
                    const listNova = parseAndFormatMaterialsLog(log.dados_novos);

                    diffHtml = `
                        <div class="mt-2.5 space-y-2 text-xs">
                            <div class="p-2.5 rounded-xl bg-rose-50/60 border border-rose-200/80 space-y-1.5">
                                <div class="font-bold text-rose-950 text-[11px] flex items-center justify-between">
                                    <span class="flex items-center gap-1.5">
                                        <span class="material-symbols-outlined text-[15px] text-rose-600">history</span>
                                        <span>Lista Anterior (${listAnt.length}):</span>
                                    </span>
                                    <span class="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-100/80 text-rose-800 border border-rose-200/60">Antes da edição</span>
                                </div>
                                ${listAnt.length > 0 ? `
                                    <div class="flex flex-wrap gap-1.5 pt-0.5">
                                        ${listAnt.map(mat => `
                                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-rose-950 border border-rose-200 shadow-2xs">
                                                <span class="w-1.5 h-1.5 rounded-full bg-rose-500 flex-shrink-0"></span>
                                                <span>${mat}</span>
                                            </span>
                                        `).join('')}
                                    </div>
                                ` : `
                                    <div class="text-[11px] text-slate-500 italic pt-0.5">Nenhum material cadastrado anteriormente.</div>
                                `}
                            </div>

                            <div class="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-1.5">
                                <div class="font-bold text-emerald-950 text-[11px] flex items-center justify-between">
                                    <span class="flex items-center gap-1.5">
                                        <span class="material-symbols-outlined text-[15px] text-emerald-600">check_circle</span>
                                        <span>Nova Lista Atualizada (${listNova.length}):</span>
                                    </span>
                                    <span class="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100/80 text-emerald-800 border border-emerald-200/60">Após a edição</span>
                                </div>
                                ${listNova.length > 0 ? `
                                    <div class="flex flex-wrap gap-1.5 pt-0.5">
                                        ${listNova.map(mat => `
                                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-emerald-950 border border-emerald-200 shadow-2xs">
                                                <span class="w-1.5 h-1.5 rounded-full bg-emerald-600 flex-shrink-0"></span>
                                                <span>${mat}</span>
                                            </span>
                                        `).join('')}
                                    </div>
                                ` : `
                                    <div class="text-[11px] text-slate-500 italic pt-0.5">Nenhum material cadastrado.</div>
                                `}
                            </div>
                        </div>
                    `;
                } else if (
                    (hasNovos && log.dados_novos && (log.dados_novos.percentual !== undefined || log.dados_novos.regraId !== undefined || log.dados_novos.artigoTR !== undefined)) ||
                    (hasAnteriores && log.dados_anteriores && (log.dados_anteriores.percentual !== undefined || log.dados_anteriores.regraId !== undefined || log.dados_anteriores.artigoTR !== undefined))
                ) {
                    const g = log.dados_novos || log.dados_anteriores || {};
                    const isRemocao = !log.dados_novos && Boolean(log.dados_anteriores);
                    const isAnistia = Boolean(g.anistiado);
                    const perc = Number(g.percentual) || 0;
                    const nomeGlosa = g.nome || g.regra || 'Glosa Administrativa';
                    const artTR = g.artigoTR ? `(${g.artigoTR})` : '';

                    diffHtml = `
                        <div class="mt-2 p-2.5 rounded-xl ${isRemocao ? 'bg-slate-50 border border-slate-200' : (isAnistia ? 'bg-emerald-50/60 border border-emerald-200/80' : 'bg-rose-50/60 border border-rose-200/80')} space-y-1.5 text-xs">
                            <div class="flex items-center justify-between gap-2">
                                <div class="flex items-center gap-1.5 font-bold text-slate-800 text-[11px]">
                                    <span class="material-symbols-outlined text-[15px] ${isRemocao ? 'text-slate-500' : (isAnistia ? 'text-emerald-600' : 'text-rose-600')}">
                                        ${isRemocao ? 'delete' : (isAnistia ? 'verified' : 'gavel')}
                                    </span>
                                    <span>${nomeGlosa}</span>
                                    ${artTR ? `<span class="text-[10px] text-slate-500 font-normal">${artTR}</span>` : ''}
                                </div>
                                <span class="px-2 py-0.5 rounded text-[10px] font-bold ${isRemocao ? 'bg-slate-200 text-slate-700 line-through' : (isAnistia ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800 border border-rose-200')}">
                                    ${isAnistia ? `Anistiada (-${perc}%)` : (isRemocao ? `Removida (-${perc}%)` : `-${perc}%`)}
                                </span>
                            </div>
                            ${g.motivo ? `
                                <div class="text-[11px] text-slate-600 bg-white/80 p-1.5 rounded-lg border border-slate-200/60">
                                    <b>Motivo:</b> ${g.motivo}
                                </div>
                            ` : ''}
                            ${g.justificativa_anistia ? `
                                <div class="text-[10.5px] text-emerald-800 bg-emerald-100/50 p-1.5 rounded-lg border border-emerald-200">
                                    <b>Justificativa da Anistia:</b> ${g.justificativa_anistia}
                                </div>
                            ` : ''}
                        </div>
                    `;
                } else if (hasAnteriores || hasNovos) {
                    const formatValueDisplay = (key, val) => {
                        if (val === null || val === undefined || val === '') return '<span class="text-slate-400 italic">Vazio</span>';
                        if (typeof val === 'boolean') return val ? '<span class="text-emerald-700 font-semibold">Sim</span>' : '<span class="text-slate-500 font-semibold">Não</span>';
                        if (typeof val === 'object') {
                            if (Array.isArray(val)) {
                                if (val.length === 0) return '<span class="text-slate-400 italic">Nenhum</span>';
                                return val.map(v => typeof v === 'object' ? (v.nome || v.material || JSON.stringify(v)) : String(v)).join(', ');
                            }
                            return `<code class="bg-slate-100 px-1 py-0.5 rounded text-[10px] break-all">${JSON.stringify(val)}</code>`;
                        }
                        return `<span class="break-words font-medium">${String(val)}</span>`;
                    };

                    const labelMap = {
                        'status': 'Status',
                        'justificativa_status': 'Justificativa de Status',
                        'observacao_final': 'Justificativa / Motivo',
                        'prioridade': 'Prioridade',
                        'status_auditoria': 'Status da Auditoria',
                        'motivo': 'Motivo',
                        'motivo_aprovacao': 'Motivo da Aprovação',
                        'motivo_desconsideracao': 'Motivo da Desconsideração',
                        'desconsiderado': 'Desconsiderado do Relatório',
                        'fechamento_id': 'ID do Fechamento',
                        'numeroFechamento': 'Nº do Fechamento',
                        'material_utilizado': 'Materiais Utilizados',
                        'material_anterior': 'Material Anterior',
                        'material_novo': 'Material Novo',
                        'quantidade_de': 'Qtd. Anterior',
                        'quantidade_para': 'Qtd. Nova',
                        'regraId': 'Regra',
                        'regra': 'Regra',
                        'justificativa': 'Justificativa',
                        'justificativa_anistia': 'Justificativa da Anistia',
                        'anistiado': 'Anistiado',
                        'tempo_total_minutos': 'Tempo Total (min)'
                    };

                    const isObjAnt = typeof log.dados_anteriores === 'object' && log.dados_anteriores !== null;
                    const isObjNov = typeof log.dados_novos === 'object' && log.dados_novos !== null;

                    if (isObjAnt || isObjNov) {
                        const antObj = isObjAnt ? log.dados_anteriores : {};
                        const novObj = isObjNov ? log.dados_novos : {};
                        const keys = Array.from(new Set([...Object.keys(antObj), ...Object.keys(novObj)]))
                            .filter(k => k !== 'historico_sessoes' && k !== 'evidencias');

                        if (keys.length > 0) {
                            const camposHtml = keys.map(k => {
                                const rotulo = labelMap[k] || k.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                                const vAnt = antObj[k];
                                const vNov = novObj[k];
                                const temAnt = k in antObj;
                                const temNov = k in novObj;

                                if (temAnt && temNov && JSON.stringify(vAnt) !== JSON.stringify(vNov)) {
                                    return `
                                        <div class="p-1.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
                                            <div class="text-[10px] font-bold text-slate-600 uppercase tracking-wide">${rotulo}</div>
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <span class="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200/80 line-through text-[10.5px]">
                                                    ${formatValueDisplay(k, vAnt)}
                                                </span>
                                                <span class="material-symbols-outlined text-[13px] text-slate-400">arrow_forward</span>
                                                <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-semibold text-[10.5px]">
                                                    ${formatValueDisplay(k, vNov)}
                                                </span>
                                            </div>
                                        </div>
                                    `;
                                } else if (temNov && !temAnt) {
                                    return `
                                        <div class="p-1.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
                                            <div class="text-[10px] font-bold text-slate-600 uppercase tracking-wide">${rotulo}</div>
                                            <div class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-semibold text-[10.5px] inline-block">
                                                ${formatValueDisplay(k, vNov)}
                                            </div>
                                        </div>
                                    `;
                                } else if (temAnt && !temNov) {
                                    return `
                                        <div class="p-1.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
                                            <div class="text-[10px] font-bold text-slate-600 uppercase tracking-wide">${rotulo}</div>
                                            <div class="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200/80 text-[10.5px] inline-block">
                                                ${formatValueDisplay(k, vAnt)}
                                            </div>
                                        </div>
                                    `;
                                } else if (temNov) {
                                    return `
                                        <div class="p-1.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
                                            <div class="text-[10px] font-bold text-slate-600 uppercase tracking-wide">${rotulo}</div>
                                            <div class="text-[10.5px] text-slate-800">${formatValueDisplay(k, vNov)}</div>
                                        </div>
                                    `;
                                }
                                return '';
                            }).filter(Boolean).join('');

                            if (camposHtml) {
                                diffHtml = `<div class="mt-2 space-y-1.5 text-xs">${camposHtml}</div>`;
                            }
                        }
                    }

                    if (!diffHtml) {
                        const antStr = typeof log.dados_anteriores === 'object' ? JSON.stringify(log.dados_anteriores) : String(log.dados_anteriores || '');
                        const novStr = typeof log.dados_novos === 'object' ? JSON.stringify(log.dados_novos) : String(log.dados_novos || '');
                        if (antStr || novStr) {
                            diffHtml = `
                                <div class="mt-2 pt-2 border-t border-outline-variant/30 text-[10.5px] text-slate-600 space-y-1">
                                    ${antStr ? `<div><b class="text-rose-700">Anterior:</b> <span class="font-mono">${antStr}</span></div>` : ''}
                                    ${novStr ? `<div><b class="text-emerald-700">Novo:</b> <span class="font-mono">${novStr}</span></div>` : ''}
                                </div>
                            `;
                        }
                    }
                }

                return `
                    <div class="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/40 space-y-1 shadow-2xs text-[11px]">
                        <div class="flex items-center justify-between gap-2 border-b border-outline-variant/20 pb-1">
                            <span class="px-2 py-0.5 rounded text-[10px] font-bold border ${badgeCls}">
                                ${log.tipo_acao || 'LOG'}
                            </span>
                            <span class="font-mono text-on-surface-variant text-[10px] flex items-center gap-1">
                                <span class="material-symbols-outlined text-[12px]">schedule</span>
                                ${dataStr}
                            </span>
                        </div>
                        <div class="text-on-surface font-medium leading-relaxed">${log.descricao || 'Alteração realizada'}</div>
                        ${diffHtml}
                        <div class="flex items-center justify-between text-[10px] text-on-surface-variant/80 pt-1 border-t border-slate-100 mt-1">
                            <span>👤 <b>Usuário:</b> ${userStr}${origStr}</span>
                        </div>
                    </div>
                `;
            }).join('');
        } catch (err) {
            console.warn('⚠️ Erro ao carregar logs no modal:', err);
            listEl.innerHTML = `<span class="text-error italic text-[11px]">Erro ao buscar histórico: ${err.message}</span>`;
        }
    }

    /**
     * Constrói o HTML dinâmico das informações detalhadas da OS para o modal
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

        const isJaUrgente = (String(item.prioridade || '').trim().toLowerCase() === 'urgente');
        const isJaCancelada = (item.normalizedStatus === 'cancelada');
        const isJaRejeitada = (item.normalizedStatus === 'rejeitada');
        const isConcluida = (item.normalizedStatus === 'concluida');
        const isPendente = (item.normalizedStatus === 'pendente');
        const isBloqueada = (item.normalizedStatus === 'bloqueada');
        const isAuditoriaConcluida = Boolean(item.isAuditoriaConcluida || String(item.statusAuditoria || '').toLowerCase().includes('conclu'));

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

        const rulesList = (window.ChamadoModel && window.ChamadoModel.AUDIT_RULES) ? window.ChamadoModel.AUDIT_RULES : [];
        let auditBadgesHtml = rulesList.filter(r => {
            // Se for manutentor, esconde regras restritas ao admin (ex: Poste/Plaqueta, Reincidência 30d, Sessão > 6h, etc.)
            if (isManutentorUser) {
                if (r.key === 'postePlaquetaDivergente' || r.key === 'reincidencia30d' || r.key === 'sessaoAcima6h' || r.key === 'outraPlaquetaProxima' || r.key === 'precisaAnexarFoto' || r.key === 'anexoFaltante') {
                    return false;
                }
            }
            // Se não for praça, esconde regra de sessão acima de 6h
            if (!item.isPraca && r.key === 'sessaoAcima6h') {
                return false;
            }
            // Se for praça, esconde regras viárias
            const viariaOnlyKeys = ['problemaDivergente', 'plaquetaDivergente', 'quantidadeDivergente', 'outraPlaquetaProxima', 'plaquetaProblematica', 'precisaAnexarFoto'];
            if (item.isPraca && viariaOnlyKeys.includes(r.key)) {
                return false;
            }
            return true;
        }).map(r => {
            const isActive = !!item[r.modelProperty];
            return `
            <div class="p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-help ${isActive ? 'bg-rose-50 border-rose-200 text-rose-900 shadow-sm' : 'bg-surface-container-low border-outline-variant/40 text-on-surface-variant hover:bg-surface-container'}" data-audit-explicacao="${r.explicacao}">
                <span class="text-[11px] font-bold leading-tight break-words pointer-events-none ${isActive ? 'text-rose-900' : 'text-on-surface'}">${r.label}</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-extrabold flex-shrink-0 pointer-events-none ${isActive ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-700'}">${isActive ? 'SIM' : 'NÃO'}</span>
            </div>
            `;
        }).join('');

        const historyBannerHtml = (this.modalHistory && this.modalHistory.length > 0) ? `
            <div class="p-2.5 bg-blue-50/95 border border-blue-200 rounded-xl flex items-center justify-between text-xs text-blue-900 shadow-2xs mb-3">
                <div class="flex items-center gap-2">
                    <span class="material-symbols-outlined text-[18px] text-blue-600 shrink-0">link</span>
                    <span>Visualizando OS referenciada / vinculada <strong class="font-mono font-bold text-blue-800">#${item.protocolo}</strong></span>
                </div>
                <button type="button" onclick="window.auditoriaController.voltarModalOS()" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-blue-700 hover:bg-blue-100 hover:text-blue-900 border border-blue-300 hover:border-blue-400 active:scale-95 transition-all shadow-2xs cursor-pointer">
                    <span class="material-symbols-outlined text-[16px]">arrow_back</span>
                    <span>Voltar para #${this.modalHistory[this.modalHistory.length - 1]}</span>
                </button>
            </div>
        ` : '';

        const motivoAprovacaoHtml = item.motivoAprovacao 
            ? (window.ChamadoModel && typeof window.ChamadoModel.formatarMotivoHtml === 'function' ? window.ChamadoModel.formatarMotivoHtml(item.motivoAprovacao, { isTable: false }) : item.motivoAprovacao)
            : '';

        return `
        ${historyBannerHtml}
        <!-- Seção 1: Solicitante & Ações Administrativas no Topo -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl space-y-1">
                <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 mb-1.5 flex items-center gap-1">
                    <span class="material-symbols-outlined text-[16px]">person</span>
                    <span>Solicitante & Atendimento</span>
                </div>
                <div><b class="text-on-surface-variant font-medium">Munícipe:</b> <span class="font-medium text-on-surface">${item.municipeNome || 'Não informado'}</span></div>
                ${(item.telefoneCelular || item.telefoneFixo || item.rawRow?.telefone_celular || item.rawRow?.telefone_fixo) ? `<div><b class="text-on-surface-variant font-medium">Telefone/Contato:</b> <span class="font-medium text-on-surface">${[item.telefoneCelular || item.rawRow?.telefone_celular, item.telefoneFixo || item.rawRow?.telefone_fixo].filter(Boolean).join(' / ')}</span></div>` : ''}
                <div><b class="text-on-surface-variant font-medium">CPF Solicitante:</b> <span class="font-medium text-on-surface">${item.maskedCpfSolicitante || 'Não informado'}</span></div>
                <div><b class="text-on-surface-variant font-medium">Cadastrado por (Abertura):</b> <span class="font-semibold text-blue-700">${opAbertura}</span></div>
                <div><b class="text-on-surface-variant font-medium">Finalizado por (Conclusão):</b> <span class="font-semibold ${item.normalizedStatus === 'concluida' ? 'text-emerald-700' : 'text-on-surface-variant'}">${opFinalizacao}</span></div>
                <div><b class="text-on-surface-variant font-medium">Prioridade:</b> <span class="font-medium text-on-surface">${item.prioridade || 'Normal'}</span></div>
                ${item.motivoAprovacao ? `
                <div class="mt-2 pt-2 border-t border-outline-variant/30 text-xs">
                    ${(window.ChamadoModel && typeof window.ChamadoModel.renderMotivoDetalhesHtml === 'function') ? window.ChamadoModel.renderMotivoDetalhesHtml(item) : `<div class="font-semibold text-amber-900 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200 inline-flex items-center flex-wrap gap-1.5 shadow-2xs text-xs leading-relaxed">${motivoAprovacaoHtml}</div>`}
                </div>` : ''}
            </div>

            <!-- Bloco 2: Ações Administrativas -->
            <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl space-y-2 flex flex-col justify-between">
                <div>
                    <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex items-center justify-between">
                        <span class="flex items-center gap-1.5">
                            <span class="material-symbols-outlined text-[18px]">admin_panel_settings</span>
                            <span>Ações Administrativas</span>
                        </span>
                        ${isAdminUser ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">Painel Admin</span>` : ''}
                    </div>
                    ${item.travadaPagamento ? `
                    <div class="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
                        <span class="material-symbols-outlined text-[18px] text-rose-700 shrink-0">lock</span>
                        <span><strong>OS Paga e Travada Permanentemente</strong>${item.medicaoPeriodoTravado ? ` (Medição ${item.medicaoPeriodoTravado})` : ''}. Materiais, glosas, fechamentos e status não podem mais ser alterados.</span>
                    </div>` : ''}
                    
                    <div class="flex flex-wrap items-center gap-2 pt-2">
                        ${isManutentorUser ? `
                            ${!isJaRejeitada && !isConcluida && !isJaCancelada ? `
                            <button type="button" onclick="window.rejeitarOSManutentor('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                <span class="material-symbols-outlined text-[16px]">thumb_down</span>
                                <span>Rejeitar OS</span>
                            </button>` : (isJaRejeitada ? `
                            <button type="button" disabled class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-300 opacity-70 cursor-not-allowed">
                                <span class="material-symbols-outlined text-[15px]">thumb_down</span>
                                <span>OS Rejeitada</span>
                            </button>` : '')}
                        ` : ''}

                        ${(!isConcluida && !isJaCancelada && !isJaRejeitada && !item.travadaPagamento) ? `
                            <button type="button" onclick="window.abrirEdicaoOS ? window.abrirEdicaoOS('${item.protocolo || item.id}', event) : (window.painelController && window.painelController.abrirEdicaoOS('${item.protocolo || item.id}', event))" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-secondary text-white hover:bg-secondary-container hover:text-on-secondary-container active:scale-95 transition-all shadow-2xs cursor-pointer" title="Editar dados desta Ordem de Serviço">
                                <span class="material-symbols-outlined text-[16px]">edit</span>
                                <span>Editar OS</span>
                            </button>
                        ` : ''}

                        ${((isAdminUser || isManutentorUser) && !item.travadaPagamento) ? `
                            <button type="button" onclick="window.editarMateriaisAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Editar lista de materiais desta OS">
                                <span class="material-symbols-outlined text-[16px]">edit_note</span>
                                <span>Editar Materiais</span>
                            </button>
                        ` : ''}

                        <button type="button" onclick="window.abrirModalAdicionarObservacao ? window.abrirModalAdicionarObservacao('${item.protocolo || item.id}') : (window.auditoriaController || window.painelController).abrirModalAdicionarObservacao('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500 text-white hover:bg-amber-600 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Adicionar uma nova observação/apontamento nesta OS">
                            <span class="material-symbols-outlined text-[16px]">add_comment</span>
                            <span>+ Nova Observação</span>
                        </button>

                        ${(isAdminUser && !item.travadaPagamento) ? `
                            <button type="button" onclick="window.auditoriaController?.corrigirPlaquetaOS('${item.protocolo || item.id}', event)" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Corrigir Plaqueta / Coordenada / Poste da OS">
                                <span class="material-symbols-outlined text-[16px]">edit_location_alt</span>
                                <span>Corrigir Plaqueta</span>
                            </button>
                            ${isAuditoriaConcluida ? `
                            <button type="button" onclick="window.desfazerAuditoriaModal('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Desfazer conclusão e reabrir auditoria">
                                <span class="material-symbols-outlined text-[16px]">undo</span>
                                <span>Desfazer Auditoria</span>
                            </button>
                            ` : `
                            <button type="button" onclick="window.confirmarAuditoriaModal('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Confirmar conclusão da auditoria desta OS">
                                <span class="material-symbols-outlined text-[16px]">verified</span>
                                <span>Confirmar Auditoria</span>
                            </button>
                            `}

                            ${isPendente ? `
                            <button type="button" onclick="window.aprovarOSAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                <span class="material-symbols-outlined text-[16px]">check</span>
                                <span>Aprovar OS</span>
                            </button>` : ''}

                            ${isBloqueada ? `
                            <button type="button" onclick="window.liberarOSBloqueadaAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Liberar OS para a empresa">
                                <span class="material-symbols-outlined text-[16px]">lock_open</span>
                                <span>Liberar OS</span>
                            </button>` : ''}

                            ${(!isConcluida && !isJaCancelada && !isJaRejeitada && !isBloqueada && !isPendente) ? `
                            <button type="button" onclick="window.bloquearOSAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Bloquear OS temporariamente">
                                <span class="material-symbols-outlined text-[16px]">lock</span>
                                <span>Bloquear OS</span>
                            </button>` : ''}

                            ${(!isConcluida && !isJaCancelada && !isJaRejeitada && !isBloqueada) ? (
                                !isJaUrgente ? `
                                <button type="button" onclick="window.alterarPrioridadeOS('${item.protocolo || item.id}', 'Urgente')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500 text-white hover:bg-amber-600 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">priority_high</span>
                                    <span>Priorizar para Urgente</span>
                                </button>` : `
                                <button type="button" onclick="window.alterarPrioridadeOS('${item.protocolo || item.id}', 'Normal')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">restart_alt</span>
                                    <span>Retornar para Normal</span>
                                </button>`
                            ) : ''}

                            ${(isConcluida || isJaCancelada || isJaRejeitada) ? `
                            <button type="button" onclick="window.reabrirOSAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                <span class="material-symbols-outlined text-[16px]">undo</span>
                                <span>${isJaCancelada ? 'Reabrir OS Cancelada' : (isConcluida ? 'Reabrir OS Concluída' : 'Reabrir OS Rejeitada')}</span>
                            </button>` : ''}

                            ${!isConcluida ? (
                                !isJaCancelada ? `
                                <button type="button" onclick="window.cancelarOSAdmin('${item.protocolo || item.id}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">block</span>
                                    <span>Cancelar OS</span>
                                </button>` : `
                                <button type="button" disabled class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-300 opacity-70 cursor-not-allowed">
                                    <span class="material-symbols-outlined text-[15px]">block</span>
                                    <span>OS Cancelada</span>
                                </button>`
                            ) : ''}
                        ` : ''}

                        ${(!isAdminUser && !isManutentorUser) ? `
                            <div class="text-slate-500 italic text-xs py-1">Atendimento registrado no sistema. Sem ações pendentes.</div>
                        ` : ''}
                    </div>
                </div>
            </div>
        </div>

        <!-- Seção Especial Auditoria: Divergências da Auditoria (Apenas para Protocolos Viários 'I') -->
        ${!isPracaOS ? `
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

            if (!obsIni && !justStatus) return '';

            let bodyObs = obsIni ? `<div>${obsIni.replace(/\n/g, '<br/>')}</div>` : '';
            if (justStatus && justStatus !== obsIni) {
                const stLower = String(item.rawStatus || item.status || '').toLowerCase();
                let labelJust = '⚖️ Justificativa de Status:';
                if (stLower.includes('abert')) labelJust = '🔄 Motivo da Reabertura:';
                else if (stLower.includes('cancel')) labelJust = '🚫 Motivo do Cancelamento:';
                else if (stLower.includes('rejeit')) labelJust = '❌ Motivo da Rejeição:';
                else if (stLower.includes('bloq')) labelJust = '🔒 Motivo do Bloqueio:';
                bodyObs += `<div class="${bodyObs ? 'mt-2 pt-2 border-t border-slate-200/60' : ''}"><b class="text-amber-800 font-semibold">${labelJust}</b> ${justStatus.replace(/\n/g, '<br/>')}</div>`;
            }

            return `
            <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-1.5">
                <div class="flex items-center justify-between mb-1">
                    <strong class="text-secondary font-bold flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-[16px]">chat</span>
                        <span>Observações de Abertura (Munícipe / Solicitante)</span>
                    </strong>
                </div>
                <div class="bg-surface-container-lowest p-2.5 rounded-lg border border-outline-variant/40 text-[11.5px] text-on-surface leading-relaxed italic">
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
            <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-2.5">
                <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex items-center justify-between">
                    <span class="flex items-center gap-1.5 text-emerald-800 font-bold">
                        <span class="material-symbols-outlined text-[18px] text-emerald-600">park</span>
                        <span>Identificação & Problemas Relatados da Praça</span>
                    </span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shadow-2xs">
                        Praça Pública
                    </span>
                </div>

                <div class="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xs space-y-2.5">
                    <!-- Nome da Praça & Problemas Principais -->
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div>
                            <span class="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Logradouro / Espaço</span>
                            <span class="text-sm font-bold text-slate-900 flex items-center gap-1.5 mt-0.5">
                                <span class="material-symbols-outlined text-[16px] text-emerald-600">location_city</span>
                                ${pracaNome}
                            </span>
                        </div>
                    </div>

                    <!-- Bloco de Problemas Relatados -->
                    <div class="space-y-1.5">
                        <span class="text-[10.5px] font-bold text-slate-700 flex items-center gap-1">
                            <span class="material-symbols-outlined text-[15px] text-amber-600">report_problem</span>
                            Problemas Relatados na Abertura:
                        </span>
                        
                        <div class="flex flex-wrap gap-1.5 pt-0.5">
                            ${(Array.isArray(problemasArray) && problemasArray.length > 0) ? problemasArray.map(p => {
                                const probNome = (typeof p === 'object' && p !== null) ? (p.problema || p.descricao || p.tipo || p.nome || 'Problema não especificado') : String(p);
                                const probQtd = (typeof p === 'object' && p !== null) ? (p.quantidade || p.qtd) : null;
                                return `
                                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-950 border border-amber-200 shadow-2xs">
                                    <span class="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0"></span>
                                    <span>${probNome}</span>
                                    ${probQtd ? `<span class="bg-amber-200/80 text-amber-900 text-[10px] font-bold px-1.5 py-0.2 rounded-full">Qtd: ${probQtd}</span>` : ''}
                                </span>
                                `;
                            }).join('') : `
                                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-950 border border-amber-200 shadow-2xs">
                                    <span class="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0"></span>
                                    <span>${fallbackProbText || 'Nenhum problema detalhado'}</span>
                                </span>
                            `}
                        </div>
                    </div>

                    <!-- Localização & Coordenadas -->
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1 border-t border-slate-100 text-xs">
                        <div class="space-y-1">
                            <div><b class="text-slate-600">Endereço:</b> <span class="font-medium text-slate-800">${enderecoPraca}</span></div>
                            ${coordReparoPraca ? `<div><b class="text-slate-600">Coordenada Reparo:</b> <span class="font-mono text-emerald-800 text-[11px]">${coordReparoPraca}</span></div>` : ''}
                        </div>

                        ${(gmaps !== '#' || waze !== '#') ? `
                        <div class="flex flex-col justify-end items-start md:items-end gap-1 pt-1 md:pt-0">
                            <span class="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Navegação GPS:</span>
                            <div class="flex items-center gap-1.5">
                                <a href="${gmaps}" target="_blank" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 active:scale-95 transition-all shadow-2xs cursor-pointer">
                                    <span class="material-symbols-outlined text-[13px] text-blue-600">map</span>
                                    <span>Google Maps</span>
                                    <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                </a>
                                <a href="${waze}" target="_blank" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-cyan-50 text-cyan-800 hover:bg-cyan-100 border border-cyan-200 active:scale-95 transition-all shadow-2xs cursor-pointer">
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
        <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-2">
            <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex items-center justify-between">
                <span class="flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-[16px]">location_on</span>
                    <span>Pontos de Manutenção (${(item.pontosDetalhados || []).length})</span>
                </span>
                <button type="button" 
                        onclick="window.abrirMapaPontosManutencao ? window.abrirMapaPontosManutencao('${item.protocolo || item.id}', event) : window.abrirMapaPonto('${item.protocolo || item.id}', 0, event)" 
                        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-secondary/10 hover:bg-secondary/20 text-secondary border border-secondary/30 transition-all cursor-pointer active:scale-95 shadow-2xs" 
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
                    <div class="p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xs space-y-2">
                        <div class="flex items-center justify-between gap-2 border-b border-outline-variant/30 pb-1 flex-wrap">
                            <div class="flex items-center gap-2">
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
                                <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1 text-xs flex flex-col justify-between h-full">
                                    <div class="space-y-1">
                                        <div class="font-bold text-slate-700 text-xs border-b border-slate-200/60 pb-1">📌 Abertura (Inicial)</div>
                                        <div><b class="text-slate-600">Plaqueta:</b> <span class="font-semibold text-slate-800">${(p.plaquetaInicial && p.plaquetaInicial !== 'Não informada') ? p.plaquetaInicial : (pIdx === 0 ? (item.plaquetaInicial || item.plaqueta || 'Não informada') : 'Não informada')}</span></div>
                                        ${!isRealAddr(endIniVal) ? `<div><b class="text-slate-600">Coordenada:</b> <span class="font-medium text-slate-800">${(p.coordenadaInicial && p.coordenadaInicial !== 'Não informada') ? p.coordenadaInicial : (pIdx === 0 ? (item.coordenadaInicial || item.coordenada || 'Não informada') : 'Não informada')}</span></div>` : ''}
                                        <div><b class="text-slate-600">Problema:</b> <span class="font-medium text-slate-800">${(p.problemaInicial && p.problemaInicial !== 'Não informado') ? p.problemaInicial : (pIdx === 0 ? (item.problemaInicial || item.problema || 'Não informado') : 'Não informado')}</span></div>
                                        ${isRealAddr(endIniVal) ? `<div><b class="text-slate-600">Endereço:</b> <span class="font-medium text-slate-800">${endIniVal}</span></div>` : ''}
                                    </div>
                                    ${navIni.hasNav ? `
                                    <div class="flex items-center gap-1.5 pt-1.5 border-t border-slate-200/60 mt-1.5">
                                        <span class="text-[10.5px] font-semibold text-slate-500 flex items-center gap-0.5">
                                            <span class="material-symbols-outlined text-[13px]">explore</span> Navegar:
                                        </span>
                                        <a href="${navIni.gmaps}" target="_blank" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-blue-100/80 text-blue-700 hover:bg-blue-200 border border-blue-200/80 active:scale-95 transition-all cursor-pointer shadow-2xs">
                                            <span class="material-symbols-outlined text-[12px] text-blue-600">map</span>
                                            <span>Maps</span>
                                            <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                        </a>
                                        <a href="${navIni.waze}" target="_blank" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-cyan-100/80 text-cyan-800 hover:bg-cyan-200 border border-cyan-200/80 active:scale-95 transition-all cursor-pointer shadow-2xs">
                                            <span class="material-symbols-outlined text-[12px] text-cyan-600">navigation</span>
                                            <span>Waze</span>
                                            <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                        </a>
                                    </div>
                                    ` : ''}
                                </div>
                            ` : (isAberturaCompartilhada ? `
                                <div class="p-2.5 rounded-lg bg-slate-100/60 border border-dashed border-slate-300 text-xs flex flex-col justify-between h-full space-y-1">
                                    <div class="space-y-1">
                                        <div class="font-bold text-slate-600 text-xs border-b border-slate-200/60 pb-1 flex items-center justify-between">
                                            <span>📌 Abertura Compartilhada</span>
                                            <span class="text-[10px] font-normal text-slate-500">Ponto adicional</span>
                                        </div>
                                        <div><b class="text-slate-600">Endereço Base:</b> <span class="font-medium text-slate-700">${isRealAddr(endIniVal) ? endIniVal : (isRealAddr(item.endereco) ? item.endereco : 'Mesmo local da OS')}</span></div>
                                        <div><b class="text-slate-600">Problema Solicitado:</b> <span class="font-medium text-slate-700">${item.problemaInicial || 'Não informado'}</span></div>
                                        ${(!isRealAddr(endIniVal) && !isRealAddr(item.endereco)) ? `<div><b class="text-slate-600">Coord. Abertura:</b> <span class="font-mono text-[11px] text-slate-600">${item.coordenadaInicial || 'Não informada'}</span></div>` : ''}
                                    </div>
                                    <div class="text-[10px] text-slate-500 italic pt-1 border-t border-slate-200/50">
                                        Ponto adicional atendido na mesma ordem de serviço.
                                    </div>
                                </div>
                            ` : `
                                <div class="p-2.5 rounded-lg bg-slate-50/70 border border-dashed border-slate-200 text-xs flex flex-col items-center justify-center text-center space-y-1 text-slate-400 italic h-full py-4">
                                    <span class="material-symbols-outlined text-[20px] text-slate-300">location_off</span>
                                    <span class="font-medium text-slate-500 text-xs">Sem dados de abertura</span>
                                    <span class="text-[10px] text-slate-400">Ponto atendido no fechamento #${p.fechamento || p.numeroFechamento || 1}</span>
                                </div>
                            `)}
                            ${p.hasFinalData ? `
                                 <div class="p-2.5 rounded-lg bg-emerald-50/40 border border-emerald-200/80 space-y-1 text-xs flex flex-col justify-between h-full">
                                     <div class="space-y-1">
                                         <div class="font-bold text-emerald-800 text-xs border-b border-emerald-200/60 pb-1">✅ Fechamento #${p.fechamento || p.numeroFechamento || 1}</div>
                                         <div><b class="text-slate-600">Plaqueta:</b> <span class="font-semibold text-emerald-900">${(p.plaquetaFinal && p.plaquetaFinal !== 'Não informada') ? p.plaquetaFinal : (pIdx === 0 ? (item.plaquetaFinal || 'Não informada') : 'Não informada')}</span></div>
                                         <div class="flex items-center gap-1.5 flex-wrap">
                                            <div><b class="text-slate-600">Coordenada:</b> <span class="font-medium text-emerald-900">${(p.coordenadaFinal && p.coordenadaFinal !== 'Não informada') ? p.coordenadaFinal : (pIdx === 0 ? (item.coordenadaReparo || 'Não informada') : 'Não informada')}</span></div>
                                            ${p.precisaoGpsMetros !== null && p.precisaoGpsMetros !== undefined ? `
                                                <span class="inline-flex items-center gap-0.5 text-[9.5px] font-bold px-1.5 py-0.5 rounded-full ${p.precisaoGpsMetros <= 20 ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : (p.precisaoGpsMetros <= 50 ? 'bg-blue-100 text-blue-800 border border-blue-200' : (p.precisaoGpsMetros <= 100 ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-rose-100 text-rose-800 border border-rose-200'))}" title="Precisão do sinal GPS capturado pelo operador">
                                                    <span>🎯 ±${Math.round(p.precisaoGpsMetros)}m</span>
                                                </span>
                                            ` : ''}
                                        </div>
                                         <div><b class="text-slate-600">Problema:</b> <span class="font-medium text-emerald-900">${(p.problemaEncontrado && p.problemaEncontrado !== 'Não informado') ? p.problemaEncontrado : (pIdx === 0 ? (item.problemaEncontrado || 'Não informado') : 'Não informado')}</span></div>
                                         ${isRealAddr(endFinVal) ? `<div><b class="text-slate-600">Endereço Reparo:</b> <span class="font-medium text-emerald-900">${endFinVal}</span></div>` : ''}
                                         ${p.posteId ? `
                                         <div class="mt-1 px-2 py-1 rounded-md bg-purple-50/70 border border-purple-200/80 text-xs">
                                             <div class="flex items-center justify-between gap-1.5">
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
                                                 <div class="mt-1 pt-0.5 border-t border-purple-200/50 flex items-center justify-between gap-1 text-[10px] font-mono text-purple-900/80 leading-tight">
                                                     <span class="truncate" title="Coordenadas do poste">${Number(p.posteLat).toFixed(6)}, ${Number(p.posteLng).toFixed(6)}</span>
                                                     <a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.posteLat},${p.posteLng}" target="_blank" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-sans font-semibold bg-white hover:bg-amber-50 text-amber-800 hover:text-amber-900 border border-amber-300 active:scale-95 transition-all cursor-pointer shrink-0 shadow-2xs leading-none" title="Ver Poste no Street View 360°">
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
                                                         class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-300 active:scale-95 transition-all shadow-2xs cursor-pointer"
                                                         title="Ver histórico da plaqueta vinculada ao poste (${postePlaq})">
                                                         <span class="material-symbols-outlined text-[13px] text-purple-700">history</span>
                                                         <span>Histórico Poste: ${postePlaq}</span>
                                                         <span class="material-symbols-outlined text-[11px] text-purple-700">open_in_new</span>
                                                     </button>
                                                 `);
                                             }

                                             if (plqDigitada && plqDigitada !== 'NÃO INFORMADA' && plqDigitada !== 'SEM PLAQUETA' && plqDigitada !== postePlaq) {
                                                 const safePlqDigitada = plqDigitada.replace(/'/g, "\\'");
                                                 tags.push(`
                                                     <button type="button"
                                                         onclick="event.stopPropagation(); window.abrirModalHistoricoPlaqueta?.('${safePlqDigitada}')"
                                                         class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 active:scale-95 transition-all shadow-2xs cursor-pointer"
                                                         title="Ver histórico da plaqueta digitada pelo técnico (${plqDigitada})">
                                                         <span class="material-symbols-outlined text-[13px] text-slate-600">history</span>
                                                         <span>Histórico Digitada: ${plqDigitada}</span>
                                                         <span class="material-symbols-outlined text-[11px] text-slate-600">open_in_new</span>
                                                     </button>
                                                 `);
                                             }

                                             if (tags.length === 0) return '';
                                             return `<div class="flex flex-wrap items-center gap-1.5 mt-1.5">${tags.join('')}</div>`;
                                         })()}
                                         ` : (p.posteNaoEncontrado ? `
                                         <div class="mt-1 px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-[10.5px] text-amber-800 flex items-center gap-1">
                                             <span class="material-symbols-outlined text-amber-600 select-none" style="font-size: 13px; line-height: 1;">info</span>
                                             <span>Operador marcou poste não encontrado no mapa</span>
                                         </div>
                                         ` : '')}
                                     </div>
                                     ${navFin.hasNav ? `
                                     <div class="flex items-center gap-1.5 pt-1.5 border-t border-emerald-200/60 mt-1.5">
                                         <span class="text-[10.5px] font-semibold text-emerald-700 flex items-center gap-0.5">
                                             <span class="material-symbols-outlined text-[13px]">explore</span> Navegar:
                                         </span>
                                         <a href="${navFin.gmaps}" target="_blank" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 active:scale-95 transition-all cursor-pointer shadow-2xs">
                                             <span class="material-symbols-outlined text-[12px] text-emerald-700">map</span>
                                             <span>Maps</span>
                                             <span class="material-symbols-outlined text-[9px] opacity-70">open_in_new</span>
                                         </a>
                                         <a href="${navFin.waze}" target="_blank" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-cyan-100 text-cyan-800 hover:bg-cyan-200 border border-cyan-300 active:scale-95 transition-all cursor-pointer shadow-2xs">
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
                                         const reincsUnicas = [];
                                         const protVistos = new Set();
                                         reincsPonto.forEach(r => {
                                             const protKey = String(r.protocoloAnterior || '').replace(/^#/, '').trim().toUpperCase();
                                             if (protKey && !protVistos.has(protKey)) {
                                                 protVistos.add(protKey);
                                                 reincsUnicas.push(r);
                                             }
                                         });
                                         if (reincsUnicas.length === 0) return '';
                                         return `
                                             <div class="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-rose-200/60 mt-1.5">
                                                 ${reincsUnicas.map(r => `
                                                     <button type="button" 
                                                         onclick="event.stopPropagation(); window.abrirDetalhesOSModal('${r.protocoloAnterior}')" 
                                                         class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-rose-100 hover:bg-rose-200 text-rose-900 border border-rose-300 active:scale-95 transition-all shadow-2xs cursor-pointer" 
                                                         title="Abrir OS #${r.protocoloAnterior} reparada há ${r.diasAtras} dias (Plaqueta: ${r.plaqueta})">
                                                         <span class="material-symbols-outlined text-[13px] text-rose-700">warning</span>
                                                         <span>Reincidente: OS #${r.protocoloAnterior}</span>
                                                         <span class="text-[9.5px] font-bold text-rose-800 bg-white/90 px-1.5 py-0.2 rounded border border-rose-200">(${r.diasAtras}d atrás)</span>
                                                         <span class="material-symbols-outlined text-[11px] text-rose-700">open_in_new</span>
                                                     </button>
                                                 `).join('')}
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
        <div class="p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-2">
            <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex items-center justify-between">
                <span class="flex items-center gap-1.5 text-blue-700 font-bold">
                    <span class="material-symbols-outlined text-[18px]">groups</span>
                    <span>Gestão de Sessões & Equipe</span>
                </span>
                ${item.tempoTotalFormatado ? `
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200 shadow-2xs">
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
                    <div class="p-3 rounded-xl ${isDesconsiderada ? 'bg-slate-100/70 border border-dashed border-rose-300 opacity-80' : 'bg-surface-container-lowest border border-outline-variant/40 shadow-2xs'} flex flex-col justify-between space-y-2">
                        <div class="flex items-center justify-between gap-1 border-b ${isDesconsiderada ? 'border-rose-200' : 'border-slate-100'} pb-1.5 flex-wrap">
                            <span class="font-bold text-[12px] ${isDesconsiderada ? 'text-slate-500 line-through' : 'text-slate-800'} flex items-center gap-1.5">
                                <span class="material-symbols-outlined text-[16px] ${isDesconsiderada ? 'text-rose-500' : 'text-blue-600'}">${iconStr}</span>
                                Sessão #${s.numero || 1}
                            </span>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeBg}">
                                    ${isDesconsiderada ? 'DESCONSIDERADA' : (s.status || 'REGISTRADA')}
                                </span>
                                ${!item.travadaPagamento ? (isDesconsiderada ? (isAdminUser ? `
                                    <button type="button" onclick="window.alternarDesconsiderarSessao('${item.protocolo || item.id}', ${s.numero || 1}, false)" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-300 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Reconsiderar esta sessão para cálculos de medição">
                                         <span class="material-symbols-outlined text-[12px]">undo</span>
                                         <span>Reconsiderar</span>
                                     </button>
                                ` : '') : ((isAdminUser || isManutentorUser) ? `
                                    <button type="button" onclick="window.alternarDesconsiderarSessao('${item.protocolo || item.id}', ${s.numero || 1}, true)" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-white text-rose-700 hover:bg-rose-50 border border-rose-300 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Desconsiderar esta sessão dos cálculos de medição">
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
                                <div class="min-w-0">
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
                        
                        <div class="text-[11px] text-slate-600 space-y-1">
                            <div class="flex items-center justify-between">
                                <span><b class="text-slate-500 font-medium">Equipe:</b> <span class="font-semibold text-slate-800">${s.qtd_eletricistas || item.qtdEletricistas || 1} Eletricista(s)</span></span>
                                ${s.tecnico ? `<span class="text-slate-500 text-[10px]"><b>Técnico:</b> ${s.tecnico}</span>` : ''}
                            </div>
                            <div class="bg-slate-50/80 p-1.5 rounded-lg border border-slate-200/60 space-y-0.5 text-[10.5px]">
                                <div><b class="text-slate-500 font-medium">Início:</b> ${dataInc}</div>
                                <div><b class="text-slate-500 font-medium">Fim:</b> ${dataFim}</div>
                            </div>
                            ${durStr ? `<div class="text-blue-700 font-bold text-[11px] pt-0.5">⏱️ Duração: ${durStr}</div>` : ''}
                            ${s.descricao_servico ? `
                            <div class="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200/80 text-[11px] text-emerald-950 space-y-0.5">
                                <b class="text-emerald-800 flex items-center gap-1 font-bold text-[10px]">
                                    <span class="material-symbols-outlined text-[13px] text-emerald-700">description</span>
                                    Descrição do Serviço:
                                </b>
                                <p class="whitespace-pre-line text-[10.5px] leading-tight font-medium text-slate-800">${s.descricao_servico}</p>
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
                                <div class="text-[10px] text-slate-500 flex flex-col gap-1.5 pt-1.5 border-t border-slate-100/80">
                                    ${s.coordenada_inicio ? `
                                        <div class="flex items-center justify-between gap-1.5 flex-wrap p-1.5 rounded-lg bg-slate-50 border border-slate-200/60">
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <div><b class="text-slate-700">📍 GPS Abertura:</b> <span class="font-mono text-[9.5px] text-slate-600">${s.coordenada_inicio}</span></div>
                                                ${(s.precisao_gps_inicio !== null && s.precisao_gps_inicio !== undefined) ? `
                                                    <span class="inline-flex items-center text-[9px] font-bold px-1 py-0.2 rounded-full ${s.precisao_gps_inicio <= 20 ? 'bg-emerald-100 text-emerald-800' : (s.precisao_gps_inicio <= 50 ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800')}" title="Precisão do GPS">±${Math.round(s.precisao_gps_inicio)}m</span>
                                                ` : ''}
                                                ${renderDistBadge(distIni, 'abertura')}
                                            </div>
                                            ${parsedIni ? `
                                            <div class="flex items-center gap-1">
                                                <a href="https://www.google.com/maps/search/?api=1&query=${parsedIni.lat},${parsedIni.lng}" target="_blank" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 transition-colors" title="Ver GPS da abertura no Google Maps">
                                                    <span>Maps</span>
                                                    <span class="material-symbols-outlined text-[9px]">open_in_new</span>
                                                </a>
                                                <a href="https://waze.com/ul?ll=${parsedIni.lat},${parsedIni.lng}&navigate=yes" target="_blank" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-cyan-100 text-cyan-800 hover:bg-cyan-200 border border-cyan-300 transition-colors" title="Ver GPS da abertura no Waze">
                                                    <span>Waze</span>
                                                    <span class="material-symbols-outlined text-[9px]">open_in_new</span>
                                                </a>
                                            </div>
                                            ` : ''}
                                        </div>
                                    ` : ''}
                                    ${s.coordenada_fim ? `
                                        <div class="flex items-center justify-between gap-1.5 flex-wrap p-1.5 rounded-lg bg-slate-50 border border-slate-200/60">
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <div><b class="text-slate-700">📍 GPS Fechamento:</b> <span class="font-mono text-[9.5px] text-slate-600">${s.coordenada_fim}</span></div>
                                                ${(s.precisao_gps_fim !== null && s.precisao_gps_fim !== undefined) ? `
                                                    <span class="inline-flex items-center text-[9px] font-bold px-1 py-0.2 rounded-full ${s.precisao_gps_fim <= 20 ? 'bg-emerald-100 text-emerald-800' : (s.precisao_gps_fim <= 50 ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800')}" title="Precisão do GPS">±${Math.round(s.precisao_gps_fim)}m</span>
                                                ` : ''}
                                                ${renderDistBadge(distFim, 'fechamento')}
                                            </div>
                                            ${parsedFim ? `
                                            <div class="flex items-center gap-1">
                                                <a href="https://www.google.com/maps/search/?api=1&query=${parsedFim.lat},${parsedFim.lng}" target="_blank" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 transition-colors" title="Ver GPS do fechamento no Google Maps">
                                                    <span>Maps</span>
                                                    <span class="material-symbols-outlined text-[9px]">open_in_new</span>
                                                </a>
                                                <a href="https://waze.com/ul?ll=${parsedFim.lat},${parsedFim.lng}&navigate=yes" target="_blank" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-cyan-100 text-cyan-800 hover:bg-cyan-200 border border-cyan-300 transition-colors" title="Ver GPS do fechamento no Waze">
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
                            <div class="pt-1.5 border-t border-slate-100/80 text-[10px]">
                                <b class="text-slate-600 flex items-center gap-1 font-semibold mb-1">
                                    <span class="material-symbols-outlined text-[13px] text-slate-500">inventory_2</span>
                                    Materiais da Sessão:
                                </b>
                                <div class="flex flex-wrap gap-1">
                                    ${(window.ChamadoModel ? window.ChamadoModel.parseMaterialsList(s.materiais) : (Array.isArray(s.materiais) ? s.materiais : [s.materiais])).map(mat => `<span class="px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[9.5px] font-medium">${mat}</span>`).join('')}
                                </div>
                            </div>
                            ` : ''}
                        </div>

                        ${(fotoEnt || fotoSai || (s.fotos_andamento && s.fotos_andamento.length > 0)) ? `
                        <div class="pt-1.5 border-t border-slate-100 space-y-1.5">
                            ${fotoEnt ? `
                            <div class="flex items-center gap-2 cursor-pointer group p-1 rounded-lg hover:bg-slate-100/80 transition-colors" onclick="${fEntIdx >= 0 ? `window.abrirGaleriaFotosModal('${item.protocolo}', ${fEntIdx})` : `window.abrirGaleriaFotosModal(${sessaoFotosPayload}, 0, '${tituloSessaoModal}')`}">
                                <div class="w-10 h-8 rounded-md overflow-hidden border border-slate-200 bg-slate-900 flex-shrink-0 relative">
                                    <img src="${fotoEnt}" alt="Foto Entrada Sessão #${s.numero}" class="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                </div>
                                <div class="flex flex-col">
                                    <span class="text-[10.5px] font-semibold text-blue-700 group-hover:underline flex items-center gap-0.5">
                                        📷 Foto de Entrada
                                    </span>
                                </div>
                            </div>
                            ` : ''}

                            ${(s.fotos_andamento && Array.isArray(s.fotos_andamento)) ? s.fotos_andamento.map((fAnd, faIdx) => {
                                const fAndIdx = item.fotosEvidencias ? item.fotosEvidencias.findIndex(f => f.url === fAnd) : -1;
                                const sessaoAndIdx = fotosSessao.findIndex(f => f.url === fAnd);
                                return `
                                <div class="flex items-center gap-2 cursor-pointer group p-1 rounded-lg hover:bg-slate-100/80 transition-colors" onclick="${fAndIdx >= 0 ? `window.abrirGaleriaFotosModal('${item.protocolo}', ${fAndIdx})` : `window.abrirGaleriaFotosModal(${sessaoFotosPayload}, ${sessaoAndIdx >= 0 ? sessaoAndIdx : 0}, '${tituloSessaoModal}')`}">
                                    <div class="w-10 h-8 rounded-md overflow-hidden border border-slate-200 bg-slate-900 flex-shrink-0 relative">
                                        <img src="${fAnd}" alt="Foto Andamento #${faIdx + 1} Sessão #${s.numero}" class="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                    </div>
                                    <div class="flex flex-col">
                                        <span class="text-[10.5px] font-semibold text-blue-700 group-hover:underline flex items-center gap-0.5">
                                            📷 Foto do Andamento #${faIdx + 1}
                                        </span>
                                    </div>
                                </div>
                                `;
                            }).join('') : ''}

                            ${fotoSai ? `
                            <div class="flex items-center gap-2 cursor-pointer group p-1 rounded-lg hover:bg-slate-100/80 transition-colors" onclick="${fSaiIdx >= 0 ? `window.abrirGaleriaFotosModal('${item.protocolo}', ${fSaiIdx})` : `window.abrirGaleriaFotosModal(${sessaoFotosPayload}, ${Math.max(0, fotosSessao.length - 1)}, '${tituloSessaoModal}')`}">
                                <div class="w-10 h-8 rounded-md overflow-hidden border border-slate-200 bg-slate-900 flex-shrink-0 relative">
                                    <img src="${fotoSai}" alt="Foto Encerramento Sessão #${s.numero}" class="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                </div>
                                <div class="flex flex-col">
                                    <span class="text-[10.5px] font-semibold text-blue-700 group-hover:underline flex items-center gap-0.5">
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
            <div class="p-3.5 bg-amber-50/60 border border-amber-200 rounded-xl space-y-3 text-xs">
                <div class="font-bold text-amber-900 text-xs border-b border-amber-200/60 pb-1.5 flex items-center justify-between">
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

                        const borderCard = isDesconsiderado ? 'border-dashed border-rose-300 bg-rose-50/20 opacity-85' : 'border-amber-200/90 bg-white';
                        const badgeStatus = isDesconsiderado
                            ? '<span class="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded border border-rose-200">DESCONSIDERADO</span>'
                            : '<span class="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200">ATIVO</span>';

                        return `
                        <div class="p-3 rounded-xl ${borderCard} shadow-2xs space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-1.5 font-bold text-amber-950 border-b ${isDesconsiderado ? 'border-rose-100' : 'border-amber-100'} pb-1.5">
                                <span class="flex items-center gap-1.5 text-[12.5px] ${isDesconsiderado ? 'line-through text-slate-500' : ''}">
                                    <span class="material-symbols-outlined text-[16px] ${isDesconsiderado ? 'text-rose-500' : 'text-amber-600'}">${isDesconsiderado ? 'block' : 'task_alt'}</span>
                                    <span>Fechamento #${numFech}</span>
                                </span>
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <span class="text-[10.5px] font-medium text-slate-600 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200/60">
                                        📅 ${dataStr} • 👤 ${f.operador || 'Técnico Responsável'}
                                    </span>
                                    ${badgeStatus}
                                    ${(f.id && !item.travadaPagamento) ? (isDesconsiderado ? (isAdminUser ? `
                                        <button type="button" onclick="window.alternarDesconsiderarFechamento('${f.id}', '${item.protocolo || item.id}', ${numFech}, false)" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-300 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Reconsiderar este fechamento para cálculos de medição">
                                             <span class="material-symbols-outlined text-[12px]">undo</span>
                                             <span>Reconsiderar</span>
                                         </button>
                                        ` : '') : ((isAdminUser || isManutentorUser) ? `
                                        <button type="button" onclick="window.alternarDesconsiderarFechamento('${f.id}', '${item.protocolo || item.id}', ${numFech}, true)" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-white text-rose-700 hover:bg-rose-50 border border-rose-300 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Desconsiderar este fechamento dos cálculos de medição">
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
                                    <div class="min-w-0">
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
                            <div class="text-[11px] text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-200/60 italic leading-relaxed">
                                "${f.relatorioTecnico || f.relatorio_tecnico || f.observacoes}"
                            </div>` : ''}

                            <div class="p-2 rounded-lg bg-amber-50/40 border border-amber-200/50 space-y-1 text-xs">
                                <div class="font-bold text-amber-900 text-[11px] flex items-center gap-1">
                                    <span class="material-symbols-outlined text-[14px] text-amber-700">inventory_2</span>
                                    <span>Materiais Utilizados neste Fechamento (${matsParsed.length}):</span>
                                </div>
                                ${matsParsed.length > 0 ? `
                                    <div class="flex flex-wrap gap-1.5 pt-1">
                                        ${matsParsed.map(mat => `
                                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-amber-950 border border-amber-200 shadow-2xs">
                                                <span class="w-1.5 h-1.5 rounded-full bg-amber-600 flex-shrink-0"></span>
                                                <span>${mat}</span>
                                            </span>
                                        `).join('')}
                                    </div>
                                ` : `
                                    <div class="text-[11px] text-slate-500 italic pt-0.5">Nenhum material cadastrado para este fechamento.</div>
                                `}
                            </div>

                            <div class="p-2 rounded-lg bg-slate-50 border border-slate-200/60 space-y-1 text-xs">
                                <div class="font-bold text-slate-700 text-[11px] flex items-center justify-between">
                                    <span class="flex items-center gap-1">
                                        <span class="material-symbols-outlined text-[14px] text-slate-600">photo_camera</span>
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
                                            <div class="relative group rounded-lg overflow-hidden border border-slate-200 cursor-pointer shadow-2xs hover:shadow-md transition-all aspect-video bg-slate-900" onclick="${clickAction}">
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
                                    <div class="text-[11px] text-slate-500 italic pt-0.5">Nenhuma foto anexada a este fechamento.</div>
                                `}
                            </div>
                        </div>
                        `;
                    }).join('')}
                </div>
            </div>
            `;
        })()}



        <!-- Seção 4: Glosas & Penalidades Contratuais (Supabase JSONB) -->
        <div class="p-3.5 bg-rose-50/40 border border-rose-200/80 rounded-xl space-y-3 text-xs">
            <div class="font-bold text-rose-950 text-xs border-b border-rose-200/60 pb-1.5 flex items-center justify-between">
                <span class="flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-[18px] text-rose-600">gavel</span>
                    <span>Glosas & Penalidades Contratuais (${(item.glosas || []).length})</span>
                </span>
                ${(!this.isManutentorUser() && !item.travadaPagamento) ? `
                <button type="button" onclick="window.auditoriaController.abrirModalAplicarGlosa('${item.protocolo || item.id}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-2xs transition-all active:scale-95 cursor-pointer">
                    <span class="material-symbols-outlined text-[13px]">add</span>
                    <span>Aplicar Glosa</span>
                </button>
                ` : ''}
            </div>

            <div id="containerListaGlosasOSAuditoria" class="space-y-2">
                ${(() => {
                    const glosas = item.glosas || [];
                    if (glosas.length === 0) {
                        return `
                        <div class="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-on-surface-variant italic text-[11px] flex items-center justify-between">
                            <span>Nenhuma glosa ou penalidade aplicada a este protocolo.</span>
                            <span class="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1">
                                <span class="material-symbols-outlined text-[12px]">verified</span> 100% Conforme
                            </span>
                        </div>
                        `;
                    }

                    return glosas.map((g, gIdx) => {
                        const isAnistiada = Boolean(g.anistiado);
                        const perc = Number(g.percentual) || 0;
                        const badgePerc = isAnistiada 
                            ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700 line-through">-${perc}% (Anistiada)</span>`
                            : `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">-${perc}% Glosa</span>`;

                        const dtStr = g.data_aplicacao ? new Date(g.data_aplicacao).toLocaleString('pt-BR') : '';

                        return `
                        <div class="p-2.5 rounded-xl bg-surface-container-lowest border ${isAnistiada ? 'border-slate-200 opacity-75' : 'border-rose-200 shadow-2xs'} space-y-1.5 text-xs">
                            <div class="flex items-center justify-between gap-2">
                                <div class="flex items-center gap-2">
                                    <span class="font-bold text-slate-800 text-[11.5px]">${g.nome || g.regra || 'Glosa Administrativa'}</span>
                                    ${g.artigoTR ? `<span class="text-[10px] text-slate-500 font-medium">(${g.artigoTR})</span>` : ''}
                                </div>
                                <div>${badgePerc}</div>
                            </div>

                            <div class="text-[11px] text-slate-600 leading-relaxed bg-slate-50/60 p-2 rounded-lg border border-slate-100">
                                <div><b>Motivo:</b> ${g.motivo || 'Motivo não informado.'}</div>
                                ${isAnistiada && g.justificativa_anistia ? `<div class="text-emerald-800 mt-1"><b>Justificativa da Anistia:</b> ${g.justificativa_anistia}</div>` : ''}
                            </div>

                            <div class="flex items-center justify-between pt-1 text-[10px] text-slate-500 border-t border-slate-100">
                                <span>👤 <b>Aplicado por:</b> ${g.aplicado_por || 'Administrador'} ${dtStr ? `• ${dtStr}` : ''}</span>
                                ${!this.isManutentorUser() ? `
                                <div class="flex items-center gap-1.5">
                                    ${!isAnistiada ? `
                                        <button type="button" onclick="window.auditoriaController.alternarAnistiaGlosa('${item.protocolo || item.id}', ${gIdx}, true)" class="px-2 py-0.5 rounded font-semibold text-emerald-700 hover:bg-emerald-50 border border-emerald-300 transition-colors" title="Relevar/Anistiar glosa no cálculo de medição">
                                            Anistiar
                                        </button>
                                    ` : `
                                        <button type="button" onclick="window.auditoriaController.alternarAnistiaGlosa('${item.protocolo || item.id}', ${gIdx}, false)" class="px-2 py-0.5 rounded font-semibold text-amber-700 hover:bg-amber-50 border border-amber-300 transition-colors" title="Reativar desconto da glosa">
                                            Reativar Glosa
                                        </button>
                                    `}
                                    <button type="button" onclick="window.auditoriaController.removerGlosaOS('${item.protocolo || item.id}', ${gIdx})" class="px-1.5 py-0.5 rounded font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 transition-colors" title="Excluir esta glosa">
                                        <span class="material-symbols-outlined text-[13px] align-middle">delete</span>
                                    </button>
                                </div>
                                ` : ((!isAnistiada && !item.travadaPagamento && window.prorrogacoesController) ? `
                                <div class="flex items-center gap-1.5">
                                    ${window.prorrogacoesController.renderBotaoReavaliacao(item.protocolo || item.id, { alvo: 'glosa_manual', glosa_index: gIdx, nome: g.nome || g.regra || 'Glosa Administrativa', percentual: perc, data_aplicacao: g.data_aplicacao || '' }, g.motivo || '')}
                                </div>
                                ` : '')}
                            </div>
                        </div>
                        `;
                    }).join('');
                })()}
            </div>
        </div>

        <!-- Seção 5: Linha do Tempo de Auditoria & Logs -->
        <div id="containerHistoricoLogsModal" class="hidden p-3 bg-surface-container-low border border-outline-variant/50 rounded-xl text-xs space-y-2">
            <div class="font-bold text-secondary text-xs border-b border-outline-variant/30 pb-1 flex items-center justify-between">
                <span class="flex items-center gap-1.5 text-indigo-700 font-bold">
                    <span class="material-symbols-outlined text-[18px]">history</span>
                    <span>Histórico do protocolo</span>
                </span>
                <button type="button" onclick="window.abrirModalAdicionarObservacao ? window.abrirModalAdicionarObservacao('${item.protocolo || item.id}') : (window.auditoriaController || window.painelController).abrirModalAdicionarObservacao('${item.protocolo || item.id}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-600 active:scale-95 text-white transition-all shadow-2xs cursor-pointer">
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
     * Abre o modal interativo para alteração da lista de materiais da OS por Administrador
     * Organizado por Fechamento, integrado ao catálogo Supabase (materiais_contrato), 
     * com autocompletar, inclusão dos 5 itens mais frequentes dos últimos 30 dias e trava estrita.
     */
    async abrirModalEdicaoMateriais(protocoloOrId) {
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
            if (!isAuthorized && (this.isManutentorUser() || (document.body && document.body.classList.contains('manutentor-view')) || window.location.href.toLowerCase().includes('manutentor'))) {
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
                console.warn('⚠️ [AuditoriaController] Erro ao carregar materiais_contrato:', e);
            }
            return null;
        })();

        // Se estiver offline ou sem catálogo do Supabase, bloqueia a edição para evitar inconsistências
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
        modalEl.className = 'fixed inset-0 z-[999999] flex items-center justify-center p-3 sm:p-5 bg-slate-900/75 backdrop-blur-xs transition-opacity animate-fade-in-up';
        modalEl.style.zIndex = '999999';

        // Renderiza o corpo do modal
        const renderModalContent = () => {
            modalEl.innerHTML = `
            <div class="bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh]">
                <!-- Header -->
                <div class="px-5 py-4 border-b border-outline-variant/60 bg-slate-50 flex justify-between items-center flex-shrink-0">
                    <div class="flex items-center gap-3">
                        <div class="p-2 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                            <span class="material-symbols-outlined text-[22px]">inventory_2</span>
                        </div>
                        <div>
                            <h3 class="font-bold text-base text-on-surface">Editar Materiais da OS</h3>
                            <p class="text-xs text-on-surface-variant font-medium">Protocolo: <span class="text-indigo-600 font-bold">#${item.protocolo || item.id}</span> ${isPracaOS ? '<span class="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">Praça Pública</span>' : ''}</p>
                        </div>
                    </div>
                    <button type="button" onclick="document.getElementById('modalEditarMateriaisAdmin').remove()" class="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer">
                        <span class="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                <!-- Body (Scrollable) -->
                <div class="p-5 space-y-5 overflow-y-auto custom-scrollbar flex-1">
                    ${fechamentosState.map((fState, fIdx) => `
                    <div class="bg-white border ${fState.desconsiderada ? 'border-dashed border-rose-300 bg-rose-50/20' : 'border-slate-200'} rounded-2xl p-4 space-y-3.5 shadow-2xs">
                        <div class="flex items-center justify-between border-b ${fState.desconsiderada ? 'border-rose-100' : 'border-slate-100'} pb-2 flex-wrap gap-2">
                            <div class="flex items-center gap-2 font-bold text-slate-800 text-xs sm:text-sm">
                                <span class="material-symbols-outlined text-[18px] ${fState.desconsiderada ? 'text-rose-500' : 'text-amber-600'}">${fState.desconsiderada ? 'block' : 'task_alt'}</span>
                                <span>${fState.isSessao ? `Sessão de Trabalho #${fState.numero}` : (fechamentosList.length > 0 ? `Fechamento #${fState.numero}` : 'Materiais Utilizados da OS')}</span>
                                ${fState.desconsiderada ? '<span class="text-[10px] px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200 font-bold">DESCONSIDERADA</span>' : ''}
                            </div>
                            <span class="text-[10.5px] font-medium text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
                                👤 ${fState.operador} ${fState.dataStr ? `• 📅 ${fState.dataStr}` : ''}
                            </span>
                        </div>

                        <!-- Formulário de Adição com Autocompletar (Estilo Finalizar.html) -->
                        <div class="flex flex-col sm:flex-row gap-2.5 items-end pt-1">
                            <div class="flex-1 w-full relative custom-combobox">
                                <label for="inputMat_${fIdx}" class="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                                    Material do Catálogo Supabase
                                </label>
                                <input type="text" 
                                       id="inputMat_${fIdx}" 
                                       placeholder="Buscar material no catálogo..." 
                                       autocomplete="off"
                                       oninput="window.filtrarMateriaisAdmin(${fIdx})"
                                       onclick="window.mostrarMateriaisAdmin(${fIdx})"
                                       onfocus="window.mostrarMateriaisAdmin(${fIdx})"
                                       class="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent rounded-lg px-3 py-2 text-xs font-medium text-slate-900 transition-all" />
                                
                                <!-- Dropdown Autocompletar -->
                                <div id="dropdownMat_${fIdx}" class="hidden max-h-48 overflow-y-auto bg-white border border-slate-300 rounded-xl shadow-2xl absolute z-50 left-0 right-0 top-full mt-1 border-t border-indigo-100 divide-y divide-slate-100"></div>
                            </div>

                            <div class="w-full sm:w-24">
                                <label for="inputQtd_${fIdx}" class="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">Qtd</label>
                                <input type="number" 
                                       id="inputQtd_${fIdx}" 
                                       min="0.1" 
                                       step="0.1" 
                                       value="1" 
                                       class="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent rounded-lg px-3 py-2 text-xs font-bold text-slate-900 transition-all text-center" />
                            </div>

                            <button type="button" 
                                    onclick="window.adicionarMaterialModalAdmin(${fIdx})" 
                                    class="w-full sm:w-auto px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs rounded-lg shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                                <span class="material-symbols-outlined text-[16px]">add</span>
                                <span>Adicionar</span>
                            </button>
                        </div>

                        <!-- Tabela de Materiais Adicionados (Estilo Finalizar.html) -->
                        <div class="overflow-x-auto border border-slate-200 rounded-xl mt-2">
                            <table class="w-full text-left text-xs">
                                <thead class="bg-slate-100 text-slate-600 font-semibold uppercase border-b border-slate-200">
                                    <tr>
                                        <th class="py-2 px-3 w-16 text-center">Qtd</th>
                                        <th class="py-2 px-3">Material / Item</th>
                                        <th class="py-2 px-3 w-16 text-center">Ação</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100 bg-white">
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
                                        <tr class="hover:bg-slate-50/80 transition-colors">
                                            <td class="py-2 px-3 font-bold text-slate-800 text-center">
                                                <span class="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-bold inline-block">${displayQtd}</span>
                                            </td>
                                            <td class="py-2 px-3 font-medium text-slate-800 text-[11.5px]">${displayNome}</td>
                                            <td class="py-2 px-3 text-center">
                                                <button type="button" 
                                                        onclick="window.removerMaterialModalAdmin(${fIdx}, ${mIdx})" 
                                                        class="p-1 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer" 
                                                        title="Remover Material">
                                                    <span class="material-symbols-outlined text-[18px]">delete</span>
                                                </button>
                                            </td>
                                        </tr>
                                        `;
                                    }).join('') : `
                                        <tr>
                                            <td colspan="3" class="py-4 px-4 text-center text-slate-400 font-medium italic text-[11px]">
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
                <div class="px-5 py-3.5 border-t border-outline-variant/60 bg-slate-50 flex justify-end items-center gap-3 flex-shrink-0">
                    <button type="button" onclick="document.getElementById('modalEditarMateriaisAdmin').remove()" class="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer">
                        Cancelar
                    </button>
                    <button type="button" id="btnSalvarMateriaisAdmin" onclick="window.salvarMateriaisAdmin('${item.protocolo || item.id}')" class="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 transition-all rounded-xl shadow-md cursor-pointer flex items-center gap-1.5">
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

            inp.classList.remove('border-red-500', 'bg-red-50', 'text-red-900', 'ring-2', 'ring-red-500');
            inp.classList.add('border-slate-300', 'bg-slate-50');

            const val = (forcedVal !== undefined ? forcedVal : inp.value).trim().toLowerCase();
            const catalog = window.opcoesMateriaisContrato || [];

            const filtered = val 
                ? catalog.filter(m => m.toLowerCase().includes(val))
                : catalog;

            if (filtered.length === 0) {
                drop.innerHTML = `<div class="p-3 text-xs text-rose-600 font-semibold italic text-center">Nenhum material correspondente no catálogo.</div>`;
                drop.style.display = 'block';
                return;
            }

            drop.innerHTML = filtered.slice(0, 60).map(mat => {
                let htmlContent = mat;
                const matchUnidade = mat.match(/\s*\(([^)]+)\)$/);
                let unidadeHTML = "";
                let baseStr = mat;
                if (matchUnidade) {
                    unidadeHTML = ` <b class="font-bold text-blue-600">(${matchUnidade[1]})</b>`;
                    baseStr = mat.replace(/\s*\(([^)]+)\)$/, '');
                }
                const partes = baseStr.split(" - ");
                if (partes.length >= 2) {
                    htmlContent = `<b class="font-bold text-slate-900">${partes[0].trim()}</b> - ${partes.slice(1).join(" - ").trim()}${unidadeHTML}`;
                } else {
                    htmlContent = baseStr + unidadeHTML;
                }

                return `<div class="px-3.5 py-2 text-xs text-slate-800 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer transition-colors" onclick="window.selecionarMaterialDropdownAdmin(${fIdx}, '${mat.replace(/'/g, "\\'")}')">${htmlContent}</div>`;
            }).join('');

            drop.style.display = 'block';
        };

        window.selecionarMaterialDropdownAdmin = (fIdx, matNome) => {
            const inp = document.getElementById(`inputMat_${fIdx}`);
            const drop = document.getElementById(`dropdownMat_${fIdx}`);
            if (inp) {
                inp.value = matNome;
                inp.classList.remove('border-red-500', 'bg-red-50', 'text-red-900', 'ring-2', 'ring-red-500');
                inp.classList.add('border-slate-300', 'bg-slate-50');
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
                inpMat.classList.add('border-red-500', 'bg-red-50', 'text-red-900', 'ring-2', 'ring-red-500');
                inpMat.focus();
                window.mostrarMateriaisAdmin(fIdx);
                return;
            }

            // Trava estrita contra o catálogo do Supabase
            const catalog = window.opcoesMateriaisContrato || [];
            const matchedCatalogItem = catalog.find(c => c.trim().toLowerCase() === rawVal.toLowerCase());

            if (!matchedCatalogItem) {
                inpMat.classList.add('border-red-500', 'bg-red-50', 'text-red-900', 'ring-2', 'ring-red-500');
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
                    await this.service.updateMaterial(prot, todosMateriaisConsolidados, null, null, sessoesAtualizadas, 'Auditoria');
                } else {
                    for (const fState of fechamentosState) {
                        await this.service.updateMaterial(prot, fState.materiais, fState.id, fState.numero, null, 'Auditoria');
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

                    // Atualiza fechamentos_os bruto e fechamentosRaw em memória
                    if (targetObj.fechamentosRaw && Array.isArray(targetObj.fechamentosRaw)) {
                        targetObj.fechamentosRaw.forEach(f => {
                            if (f) f.materiais = isPracaOS ? [...todosMateriaisConsolidados] : f.materiais;
                        });
                    }
                    if (targetObj.fechamentos_os && Array.isArray(targetObj.fechamentos_os)) {
                        targetObj.fechamentos_os.forEach(f => {
                            if (f) f.materiais = isPracaOS ? [...todosMateriaisConsolidados] : f.materiais;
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
                        // Sincroniza a propriedade sessoesList em memoria para atualizar calculos e auditoria
                        if (targetObj.sessoesList && Array.isArray(targetObj.sessoesList)) {
                            fechamentosState.forEach((fState) => {
                                const sIdx = targetObj.sessoesList.findIndex(s => Number(s.numero) === Number(fState.numero));
                                if (sIdx >= 0) {
                                    targetObj.sessoesList[sIdx].materiais = [...fState.materiais];
                                } else if (targetObj.sessoesList.length === 1) {
                                    targetObj.sessoesList[0].materiais = [...fState.materiais];
                                }
                            });
                        }
                    }
                };

                updateItemRef(item);

                // Atualiza o item em todas as listas de cache ativas no controlador
                [this.chamadosList, this.concludedList, this.pracaServicesList, this.viariaConcludedList, this.emergenciaServicesList, this.auditDivergentList, window.chamadosListCache].forEach(arr => {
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

                // Atualiza a lista de divergentes da auditoria com base no estado atualizado
                if (Array.isArray(this.concludedList)) {
                    this.auditDivergentList = this.concludedList.filter(o => o && this.isItemDivergent(o));
                }

                document.removeEventListener('click', fecharDropdownsOnClickOutside);

                const mEdit = document.getElementById('modalEditarMateriaisAdmin');
                if (mEdit) mEdit.remove();

                // Se a alteração de material for realizada por usuário do tipo manutentor,
                // reverte o status de auditoria para 'Pendente' para que seja auditada novamente caso já estivesse concluída
                const isManutentor = typeof this.isManutentorUser === 'function' ? this.isManutentorUser() : false;
                let auditoriaRevertida = false;
                if (isManutentor) {
                    try {
                        const targetId = (item && item.id) ? item.id : prot;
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
                        [this.chamadosList, this.concludedList, this.pracaServicesList, this.viariaConcludedList, this.emergenciaServicesList, this.auditDivergentList, window.chamadosListCache].forEach(arr => {
                            if (Array.isArray(arr)) {
                                arr.filter(o => o && (String(o.protocolo || "").toUpperCase() === String(prot).toUpperCase() || String(o.id || "") === String(prot)))
                                   .forEach(o => updateAuditoriaRef(o));
                            }
                        });
                        auditoriaRevertida = true;
                    } catch (eAudit) {
                        console.warn('⚠️ [AuditoriaController] Erro ao reverter status de auditoria após alteração de material por manutentor:', eAudit);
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

                if (typeof this.renderOSTable === 'function') this.renderOSTable(this.auditDivergentList);
                if (typeof this.renderPracaTable === 'function') this.renderPracaTable(this.pracaServicesList);
                if (typeof this.renderCompletedTable === 'function') this.renderCompletedTable(this.viariaConcludedList);
                if (typeof this.renderEmergenciaTable === 'function') this.renderEmergenciaTable(this.emergenciaServicesList);

                // Re-aplica os filtros ativos nas tabelas
                if (typeof window.applyCombinedFilters === 'function') {
                    window.applyCombinedFilters();
                }
                if (typeof window.applyPracaServicesFilters === 'function') {
                    window.applyPracaServicesFilters();
                }
                if (typeof window.applyCompletedServicesFilters === 'function') {
                    window.applyCompletedServicesFilters();
                }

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
                onConfirm: () => {}
            });
            return;
        }

        let m = document.getElementById('modalSucessoAdminHTML');
        if (m) m.remove();
        m = document.createElement('div');
        m.id = 'modalSucessoAdminHTML';
        m.className = 'fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs transition-opacity animate-fade-in-up';
        m.style.zIndex = '999999';
        m.innerHTML = `
            <div class="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 text-center">
                <div class="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto flex-shrink-0">
                    <span class="material-symbols-outlined text-[28px]">check_circle</span>
                </div>
                <div class="space-y-1">
                    <h3 class="font-bold text-base text-slate-900">${titulo}</h3>
                    <p class="text-xs font-medium text-slate-600 leading-relaxed">${mensagem}</p>
                </div>
                <div class="pt-2">
                    <button type="button" onclick="document.getElementById('modalSucessoAdminHTML').remove()" class="w-full py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer">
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
                onConfirm: () => {}
            });
            return;
        }

        let m = document.getElementById('modalErroAdminHTML');
        if (m) m.remove();
        m = document.createElement('div');
        m.id = 'modalErroAdminHTML';
        m.className = 'fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs transition-opacity animate-fade-in-up';
        m.style.zIndex = '999999';
        m.innerHTML = `
            <div class="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 text-center">
                <div class="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto flex-shrink-0">
                    <span class="material-symbols-outlined text-[28px]">error</span>
                </div>
                <div class="space-y-1">
                    <h3 class="font-bold text-base text-slate-900">${titulo}</h3>
                    <p class="text-xs font-medium text-slate-600 leading-relaxed">${mensagem}</p>
                </div>
                <div class="pt-2">
                    <button type="button" onclick="document.getElementById('modalErroAdminHTML').remove()" class="w-full py-2 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer">
                        Fechar
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(m);
    }

    /**
     * Abre o modal ou diálogo para aplicação de glosa contratual no protocolo selecionado
     */
    async abrirModalAplicarGlosa(protocoloOrId) {
        const item = (this.chamadosList || window.chamadosListCache || []).find(o => 
            String(o.protocolo || '').toUpperCase() === String(protocoloOrId || '').toUpperCase() || 
            String(o.id || '') === String(protocoloOrId)
        );
        if (!item) {
            this.exibirModalErroHTML('Não Encontrada', 'Ordem de serviço não encontrada para aplicação de glosa.');
            return;
        }

        let modal = document.getElementById('modalAplicarGlosaAdmin');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'modalAplicarGlosaAdmin';
            modal.className = 'fixed inset-0 z-[70000] hidden flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm';
            modal.innerHTML = `
                <div class="bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden text-on-surface">
                    <div class="flex items-center justify-between px-5 py-4 border-b border-outline-variant bg-surface-container-low">
                        <div class="flex items-center gap-2">
                            <span class="material-symbols-outlined text-rose-600 text-[22px]">gavel</span>
                            <h3 class="font-bold text-sm text-slate-800" id="modalGlosaTitulo">Aplicar Glosa Contratual</h3>
                        </div>
                        <button type="button" onclick="document.getElementById('modalAplicarGlosaAdmin').classList.add('hidden')" class="text-slate-400 hover:text-slate-700 p-1 rounded-lg">
                            <span class="material-symbols-outlined text-xl">close</span>
                        </button>
                    </div>
                    <form id="formAplicarGlosaAdmin" class="p-5 space-y-4 text-xs" onsubmit="event.preventDefault(); (window.auditoriaController || window.painelController).confirmarAplicacaoGlosa();">
                        <input type="hidden" id="glosa_form_protocolo" value="" />
                        <div>
                            <label class="font-bold text-slate-700 block mb-1">Regra / Infração Contratual:</label>
                            <select id="glosa_form_regra" class="w-full text-xs border border-outline-variant rounded-lg p-2.5 bg-surface-container-lowest text-on-surface focus:ring-1 focus:ring-secondary outline-none" onchange="(window.auditoriaController || window.painelController).onSelectRegraGlosa(this.value)">
                                <option value="sem_plaqueta" data-art="Item 7.6.3" data-perc="20">Ausência / Ilegibilidade de Plaqueta (-20%) - Item 7.6.3</option>
                                <option value="foto_inadequada" data-art="Item 8.3.1.1" data-perc="20">Foto sem Derredores / Detalhes Incompletos (-20%) - Item 8.3.1.1</option>
                                <option value="foto_ausente_incompleta" data-art="Item 8.3.1.3" data-perc="100">Falta de Registro Fotográfico Antes/Depois (-100%) - Item 8.3.1.3</option>
                                <option value="falta_checkin_checkout" data-art="Item 8.4.3" data-perc="15">Descumprimento Check-in/Check-out no App (-15%) - Item 8.4.3</option>
                                <option value="atraso_execucao" data-art="Item 7.1.4" data-perc="10">Atraso na Execução (10% por dia útil) - Item 7.1.4</option>
                                <option value="personalizada" data-art="Administrativo" data-perc="0">Outra Glosa / Penalidade Personalizada</option>
                            </select>
                        </div>
                        <div class="grid grid-cols-2 gap-3">
                            <div>
                                <label class="font-bold text-slate-700 block mb-1">Artigo / Referência TR:</label>
                                <input type="text" id="glosa_form_artigo" value="Item 7.6.3" class="w-full text-xs border border-outline-variant rounded-lg p-2 bg-surface-container-lowest" required />
                            </div>
                            <div>
                                <label class="font-bold text-slate-700 block mb-1">% Glosa (Desconto):</label>
                                <div class="flex items-center gap-1">
                                    <input type="number" step="0.5" min="1" max="100" id="glosa_form_perc" value="20" class="w-full text-xs font-bold border border-outline-variant rounded-lg p-2 bg-surface-container-lowest" required />
                                    <span class="font-bold text-slate-500">%</span>
                                </div>
                            </div>
                        </div>
                        <div>
                            <label class="font-bold text-slate-700 block mb-1">Motivo / Descrição da Não Conformidade:</label>
                            <textarea id="glosa_form_motivo" rows="3" class="w-full text-xs border border-outline-variant rounded-lg p-2 bg-surface-container-lowest text-on-surface focus:ring-1 focus:ring-secondary outline-none" placeholder="Informe detalhadamente o motivo da penalidade ou evidência encontrada..." required></textarea>
                        </div>
                        <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                            <button type="button" onclick="document.getElementById('modalAplicarGlosaAdmin').classList.add('hidden')" class="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors">
                                Cancelar
                            </button>
                            <button type="submit" id="btnConfirmarGlosaAdmin" class="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-2xs transition-colors flex items-center gap-1.5">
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

            await this.salvarGlosasNoBanco(prot, glosasAtuais);

            if (window.NotificacoesService && typeof window.NotificacoesService.notificarGlosa === 'function') {
                window.NotificacoesService.notificarGlosa({
                    acao: 'aplicada',
                    protocolo: prot,
                    nomeGlosa: novaGlosa.nome,
                    percentual: perc,
                    artigoTR: novaGlosa.artigoTR,
                    motivo: motivo,
                    origemTela: 'Auditoria'
                });
            }

            if (item) item.glosas = glosasAtuais;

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
                        origemTela: 'Auditoria'
                    });
                }
            }

            document.getElementById('modalAplicarGlosaAdmin')?.classList.add('hidden');

            await this.abrirDetalhesOSModal(prot);

            this.exibirModalSucessoHTML(
                'Glosa Aplicada com Sucesso',
                `A glosa de <strong class="text-rose-700 font-bold">-${perc}%</strong> foi aplicada e registrada com sucesso ao protocolo <strong class="text-slate-900 font-bold">#${prot}</strong>.`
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
                        origemTela: 'Auditoria'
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
                            origemTela: 'Auditoria'
                        });
                    }
                }

                await this.abrirDetalhesOSModal(prot);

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
                    ? `Deseja anistiar a glosa <strong class="text-slate-900">${glosa.nome || 'selecionada'} (-${glosa.percentual || 0}%)</strong> do protocolo <strong>#${prot}</strong>?`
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

    async removerGlosaOS(prot, glosaIndex) {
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
                            origemTela: 'Auditoria'
                        });
                    }
                }

                await this.abrirDetalhesOSModal(prot);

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

        // 2. Se não atualizou nada, tenta em ordens_servico_pracas
        if (!updated) {
            let resPracas = await client
                .from('ordens_servico_pracas')
                .update({ glosas: glosasList })
                .or(filterClause)
                .select();
            if (resPracas.data && resPracas.data.length > 0) {
                updated = true;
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
     * Abre modal para adicionar uma nova observação/apontamento na OS
     * Registra como log no histórico (logs_protocolos) e recarrega os logs no modal de detalhes
     * @param {string} protocoloOrId
     */
    abrirModalAdicionarObservacao(protocoloOrId) {
        const item = (this.chamadosList || []).find(c => 
            String(c.protocolo || '').toUpperCase() === String(protocoloOrId || '').toUpperCase() || 
            String(c.id || '') === String(protocoloOrId || '')
        );

        const protocol = item ? (item.protocolo || protocoloOrId) : protocoloOrId;
        if (!protocol) {
            window.showAlertModal('Protocolo não informado.');
            return;
        }

        let existingModal = document.getElementById('modalAdicionarObservacaoOS');
        if (existingModal) existingModal.remove();

        const modalEl = document.createElement('div');
        modalEl.id = 'modalAdicionarObservacaoOS';
        modalEl.className = 'fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs transition-opacity animate-fade-in-up';
        modalEl.style.zIndex = '999999';

        const endTexto = item ? (item.endereco || 'Endereço da OS') : '';

        modalEl.innerHTML = `
            <div class="bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col text-on-surface">
                <!-- Header -->
                <div class="px-5 py-4 border-b border-outline-variant/60 bg-surface-container-low flex justify-between items-center">
                    <div class="flex items-center gap-3">
                        <div class="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0">
                            <span class="material-symbols-outlined text-[20px]">add_comment</span>
                        </div>
                        <div>
                            <h3 class="font-bold text-sm text-on-surface">Nova Observação / Apontamento</h3>
                            <p class="text-[11px] text-on-surface-variant font-medium">Protocolo: <span class="font-mono font-bold text-amber-700">#${protocol}</span> ${endTexto ? `• ${endTexto}` : ''}</p>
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
                            <span class="material-symbols-outlined text-[15px] text-amber-600">edit_note</span>
                            <span>Descrição da Observação:</span>
                        </label>
                        <textarea id="txtNovaObservacaoOS" rows="4" placeholder="Digite as informações, anotações técnicas, histórico ou parecer sobre esta OS..." class="w-full text-xs p-3 rounded-xl border border-outline-variant/80 bg-surface-container-lowest text-on-surface focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:border-amber-500 transition-all resize-y placeholder:text-on-surface-variant/50"></textarea>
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
                    <button type="button" id="btnSalvarObservacaoOS" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 active:scale-95 text-white transition-all shadow-xs cursor-pointer">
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
                    await this.service.adicionarObservacaoOS(protocol, texto, 'Auditoria');

                    // Fecha o modal de formulário
                    modalEl.remove();

                    // Recarrega a listagem de logs no modal de detalhes se estiver aberto
                    if (typeof this.carregarLogsNoModal === 'function') {
                        await this.carregarLogsNoModal(protocol);
                    }

                    // Toast de confirmação
                    const toast = document.createElement('div');
                    toast.className = 'fixed bottom-5 right-5 z-[999999] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-2xl flex items-center gap-2 border border-slate-700 animate-fade-in-up';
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

// Global helpers for row click details modal & material editing & observations
window.abrirModalAdicionarObservacao = function(protocoloOrId) {
    const path = (window.location.pathname || '').toLowerCase();
    const sidebar = document.querySelector('app-sidebar');
    const activePage = sidebar ? sidebar.getAttribute('active') : '';
    const isAuditoria = path.includes('auditoria') || activePage === 'auditoria' || !!document.getElementById('tabelaChamadosAuditoria');

    if (isAuditoria) {
        if (window.auditoriaController && typeof window.auditoriaController.abrirModalAdicionarObservacao === 'function') {
            return window.auditoriaController.abrirModalAdicionarObservacao(protocoloOrId);
        }
        if (window.painelController && typeof window.painelController.abrirModalAdicionarObservacao === 'function') {
            return window.painelController.abrirModalAdicionarObservacao(protocoloOrId);
        }
    } else {
        if (window.painelController && typeof window.painelController.abrirModalAdicionarObservacao === 'function') {
            return window.painelController.abrirModalAdicionarObservacao(protocoloOrId);
        }
        if (window.auditoriaController && typeof window.auditoriaController.abrirModalAdicionarObservacao === 'function') {
            return window.auditoriaController.abrirModalAdicionarObservacao(protocoloOrId);
        }
    }

    // Fallback: instancia temporária ou busca genérica
    if (window.AuditoriaController) {
        const ctrl = window.auditoriaController || new window.AuditoriaController();
        return ctrl.abrirModalAdicionarObservacao(protocoloOrId);
    }
    if (window.PainelController) {
        const ctrl = window.painelController || new window.PainelController();
        return ctrl.abrirModalAdicionarObservacao(protocoloOrId);
    }
};

window.editarMateriaisAdmin = function(id) {
    const path = (window.location.pathname || '').toLowerCase();
    const sidebar = document.querySelector('app-sidebar');
    const activePage = sidebar ? sidebar.getAttribute('active') : '';
    const isAuditoria = path.includes('auditoria') || activePage === 'auditoria' || !!document.getElementById('tabelaChamadosAuditoria');

    if (isAuditoria) {
        if (window.auditoriaController && typeof window.auditoriaController.abrirModalEdicaoMateriais === 'function') {
            return window.auditoriaController.abrirModalEdicaoMateriais(id);
        }
        if (window.painelController && typeof window.painelController.abrirModalEdicaoMateriais === 'function') {
            return window.painelController.abrirModalEdicaoMateriais(id);
        }
    } else {
        if (window.painelController && typeof window.painelController.abrirModalEdicaoMateriais === 'function') {
            return window.painelController.abrirModalEdicaoMateriais(id);
        }
        if (window.auditoriaController && typeof window.auditoriaController.abrirModalEdicaoMateriais === 'function') {
            return window.auditoriaController.abrirModalEdicaoMateriais(id);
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
        if (window.auditoriaController && typeof window.auditoriaController.abrirDetalhesOSModal === 'function') {
            return window.auditoriaController.abrirDetalhesOSModal(id);
        }
        if (window.painelController && typeof window.painelController.abrirDetalhesOSModal === 'function') {
            return window.painelController.abrirDetalhesOSModal(id);
        }
    } else {
        if (window.painelController && typeof window.painelController.abrirDetalhesOSModal === 'function') {
            return window.painelController.abrirDetalhesOSModal(id);
        }
        if (window.auditoriaController && typeof window.auditoriaController.abrirDetalhesOSModal === 'function') {
            return window.auditoriaController.abrirDetalhesOSModal(id);
        }
    }

    if (typeof window.abrirModalDetalhesPrincipal === 'function') {
        window.abrirModalDetalhesPrincipal(id);
    } else {
        console.warn('Controller não encontrado para abrir detalhes da OS:', id);
    }
};

window.confirmarAuditoriaModal = async function(idOrProtocol) {
    if (window.isCurrentUserManutentor && window.isCurrentUserManutentor()) {
        window.showAlertModal('Ação não permitida para o perfil Manutentor.');
        return;
    }
    if (!idOrProtocol || !window.auditoriaController) return;

    try {
        await window.auditoriaController.concluirAuditoria(idOrProtocol);

        // Atualiza badge de auditoria no topo do modal se estiver aberto
        const elAuditBadge = document.getElementById('detalheModalAuditBadge');
        if (elAuditBadge) {
            elAuditBadge.innerText = 'Auditoria Concluída';
            elAuditBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300';
        }

        // Re-renderiza o corpo do modal com o novo estado in-memory (sem fetch adicional)
        const cleanVal = String(idOrProtocol).replace(/^#/, '').trim().toUpperCase();
        const list = window.auditoriaController.chamadosList || window.chamadosListCache || [];
        const item = list.find(c => {
            const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
            const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === cleanVal || cid === cleanVal;
        });

        if (item) {
            const container = document.getElementById('detalheModalConteudo');
            if (container) {
                container.innerHTML = window.auditoriaController.buildDetalhesOSModalHtml(item);
                window.auditoriaController.carregarLogsNoModal(item.protocolo);
                window.auditoriaController.setupGlobalAuditTooltip();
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
    if (!idOrProtocol || !window.auditoriaController) return;

    const cleanVal = String(idOrProtocol).replace(/^#/, '').trim().toUpperCase();

    const executar = async () => {
        try {
            await window.auditoriaController.desfazerAuditoria(idOrProtocol);

            // Atualiza badge de auditoria no topo do modal
            const elAuditBadge = document.getElementById('detalheModalAuditBadge');
            if (elAuditBadge) {
                elAuditBadge.innerText = 'Auditoria Pendente';
                elAuditBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-300';
            }

            // Re-renderiza o corpo do modal com o novo estado in-memory (sem fetch adicional)
            const list = window.auditoriaController.chamadosList || window.chamadosListCache || [];
            const item = list.find(c => {
                const p = String(c.protocolo || '').replace(/^#/, '').trim().toUpperCase();
                const cid = String(c.id || '').replace(/^#/, '').trim().toUpperCase();
                return p === cleanVal || cid === cleanVal;
            });

            if (item) {
                const container = document.getElementById('detalheModalConteudo');
                if (container) {
                    container.innerHTML = window.auditoriaController.buildDetalhesOSModalHtml(item);
                    window.auditoriaController.carregarLogsNoModal(item.protocolo);
                    window.auditoriaController.setupGlobalAuditTooltip();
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

// Se PainelController.js não tiver sido carregado na tela de Auditoria, garante alternarDesconsiderarSessao disponível
if (typeof window.alternarDesconsiderarSessao !== 'function') {
    window.alternarDesconsiderarSessao = async function(osId, numeroSessao, desconsiderar) {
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

        const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.auditoriaController ? window.auditoriaController.chamadosList : []) || (window.painelController ? window.painelController.chamadosList : []) || []);
        let item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
        const protocol = item ? (item.protocolo || osId) : osId;

        const tituloConfirma = desconsiderar ? 'Desconsiderar Sessão' : 'Reconsiderar Sessão';
        const msgConfirma = desconsiderar 
            ? `Deseja realmente desconsiderar a <strong class="text-on-surface font-bold">Sessão #${numeroSessao}</strong> da OS <strong class="font-mono font-bold">#${protocol}</strong>?<br>Ela deixará de somar horas de eletricista e materiais na medição.`
            : `Deseja restabelecer a <strong class="text-on-surface font-bold">Sessão #${numeroSessao}</strong> da OS <strong class="font-mono font-bold">#${protocol}</strong>?<br>Ela voltará a ser computada normalmente na medição.`;

        const executarAcao = async (motivoJustificativa = '') => {
            try {
                const service = new window.ChamadosService();
                await service.alternarDesconsiderarSessao(protocol, numeroSessao, desconsiderar, motivoJustificativa, 'Auditoria');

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

                const usuarioLogado = (window.AuthGuard && typeof window.AuthGuard.getUsuarioAtual === 'function') 
                    ? window.AuthGuard.getUsuarioAtual() 
                    : (localStorage.getItem('usuario_nome') || 'Administrador');

                const updateInMemory = (targetList) => {
                    if (!Array.isArray(targetList)) return;
                    const idx = targetList.findIndex(o => o && (String(o.protocolo || "").toUpperCase() === String(protocol).toUpperCase() || String(o.id || "") === String(protocol)));
                    if (idx >= 0) {
                        if (updatedItem) {
                            targetList[idx] = updatedItem;
                        }
                        const obj = targetList[idx];
                        if (obj) {
                            let sessoes = obj.historicoSessoes || obj.historico_sessoes;
                            if (typeof sessoes === 'string') {
                                try { sessoes = JSON.parse(sessoes); } catch(e) {}
                            }
                            if (Array.isArray(sessoes)) {
                                sessoes.forEach(s => {
                                    if (parseInt(s.numero, 10) === parseInt(numeroSessao, 10)) {
                                        s.desconsiderada = Boolean(desconsiderar);
                                        s.desconsiderada_em = desconsiderar ? new Date().toISOString() : null;
                                        s.desconsiderada_por = desconsiderar ? usuarioLogado : null;
                                        s.motivo_desconsideracao = desconsiderar ? (motivoJustificativa || null) : null;
                                    }
                                });
                                obj.historicoSessoes = sessoes;
                                obj.historico_sessoes = sessoes;
                                if (obj.sessoesList && Array.isArray(obj.sessoesList)) {
                                    obj.sessoesList.forEach(s => {
                                        if (parseInt(s.numero, 10) === parseInt(numeroSessao, 10)) {
                                            s.desconsiderada = Boolean(desconsiderar);
                                            s.desconsiderada_em = desconsiderar ? new Date().toISOString() : null;
                                            s.desconsiderada_por = desconsiderar ? usuarioLogado : null;
                                            s.motivo_desconsideracao = desconsiderar ? (motivoJustificativa || null) : null;
                                        }
                                    });
                                }
                            }
                        }
                    }
                };

                [
                    window.chamadosListCache,
                    window.dadosOSsAbertasCache,
                    window.auditoriaController?.chamadosList,
                    window.auditoriaController?.concludedList,
                    window.auditoriaController?.pracaServicesList,
                    window.painelController?.chamadosList
                ].forEach(l => updateInMemory(l));

                const finalItem = updatedItem || item;

                const container = document.getElementById('detalheModalConteudo');
                if (container && finalItem) {
                    const ctrl = window.auditoriaController || window.painelController;
                    if (ctrl && typeof ctrl.buildDetalhesOSModalHtml === 'function') {
                        container.innerHTML = ctrl.buildDetalhesOSModalHtml(finalItem);
                    }
                }

                const msgSucesso = `Sessão #${numeroSessao} ${desconsiderar ? 'desconsiderada' : 'reconsiderada'} com sucesso!`;
                if (window.auditoriaController && typeof window.auditoriaController.showSuccessToast === 'function') {
                    window.auditoriaController.showSuccessToast(msgSucesso);
                } else if (window.painelController && typeof window.painelController.showSuccessToast === 'function') {
                    window.painelController.showSuccessToast(msgSucesso);
                } else {
                    const toast = document.createElement('div');
                    toast.className = 'fixed bottom-5 right-5 z-[99999] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-2xl flex items-center gap-2 border border-slate-700 animate-bounce';
                    toast.innerHTML = `<span class="material-symbols-outlined text-[18px] text-emerald-400">check_circle</span><span>${msgSucesso}</span>`;
                    document.body.appendChild(toast);
                    setTimeout(() => toast.remove(), 3000);
                }
            } catch (err) {
                console.error('❌ Erro ao alternar status da sessão em Auditoria:', err);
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
                requireJustification: Boolean(desconsiderar),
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
}

if (typeof window.alternarDesconsiderarFechamento !== 'function') {
    window.alternarDesconsiderarFechamento = async function(fechamentoId, osId, numeroFechamento, desconsiderar) {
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

        const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.auditoriaController ? window.auditoriaController.chamadosList : []) || (window.painelController ? window.painelController.chamadosList : []) || []);
        let item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
        const protocol = item ? (item.protocolo || osId) : osId;

        const tituloConfirma = desconsiderar ? 'Desconsiderar Fechamento' : 'Reconsiderar Fechamento';
        const msgConfirma = desconsiderar 
            ? `Deseja realmente desconsiderar o <strong class="text-on-surface font-bold">Fechamento #${numeroFechamento}</strong> da OS <strong class="font-mono font-bold">#${protocol}</strong>?<br>Os materiais deste fechamento deixarão de ser computados na medição contratual.`
            : `Deseja restabelecer o <strong class="text-on-surface font-bold">Fechamento #${numeroFechamento}</strong> da OS <strong class="font-mono font-bold">#${protocol}</strong>?<br>Ele voltará a ser computado normalmente na medição.`;

        const executarAcao = async (motivoJustificativa = '') => {
            try {
                const service = new window.ChamadosService();
                await service.alternarDesconsiderarFechamento(fechamentoId, protocol, numeroFechamento, desconsiderar, motivoJustificativa, 'Auditoria');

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
                    window.painelController?.chamadosList,
                    window.auditoriaController?.chamadosList,
                    window.auditoriaController?.concludedList,
                    window.auditoriaController?.pracaServicesList
                ].forEach(l => updateInMemory(l));

                const finalItem = updatedItem || item;

                if (window.medicaoController && typeof window.medicaoController.processarECalcular === 'function') {
                    try {
                        window.medicaoController.processarECalcular();
                        if (typeof window.medicaoController.renderMedicaoMensal === 'function') {
                            window.medicaoController.renderMedicaoMensal();
                        }
                    } catch(e) {}
                }

                const container = document.getElementById('detalheModalConteudo');
                if (container && finalItem) {
                    const ctrl = window.auditoriaController || window.painelController;
                    if (ctrl && typeof ctrl.buildDetalhesOSModalHtml === 'function') {
                        container.innerHTML = ctrl.buildDetalhesOSModalHtml(finalItem);
                    }
                }

                const msgSucesso = `Fechamento #${numeroFechamento} ${desconsiderar ? 'desconsiderado' : 'reconsiderado'} com sucesso!`;
                if (window.auditoriaController && typeof window.auditoriaController.showSuccessToast === 'function') {
                    window.auditoriaController.showSuccessToast(msgSucesso);
                } else if (window.painelController && typeof window.painelController.showSuccessToast === 'function') {
                    window.painelController.showSuccessToast(msgSucesso);
                } else {
                    const toast = document.createElement('div');
                    toast.className = 'fixed bottom-5 right-5 z-[99999] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-2xl flex items-center gap-2 border border-slate-700 animate-bounce';
                    toast.innerHTML = `<span class="material-symbols-outlined text-[18px] text-emerald-400">check_circle</span><span>${msgSucesso}</span>`;
                    document.body.appendChild(toast);
                    setTimeout(() => toast.remove(), 3000);
                }
            } catch (err) {
                console.error('❌ Erro ao alternar status do fechamento em Auditoria:', err);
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
                requireJustification: Boolean(desconsiderar),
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
}

// Helpers globais para ações administrativas (Reabrir, Alterar Prioridade, Rejeitar, Cancelar)
if (typeof window.reabrirOSAdmin !== 'function') {
    window.reabrirOSAdmin = async function(osId) {
        const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.auditoriaController ? window.auditoriaController.chamadosList : []) || (window.painelController ? window.painelController.chamadosList : []) || []);
        const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
        const protocol = item ? item.protocolo : osId;
        const isCancelada = item && item.normalizedStatus === 'cancelada';
        const isConcluida = item && item.normalizedStatus === 'concluida';
        const isRejeitada = item && item.normalizedStatus === 'rejeitada';

        let actionTitle = 'Reabrir Ordem de Serviço';
        if (isCancelada) actionTitle = 'Reabrir OS Cancelada';
        else if (isConcluida) actionTitle = 'Reabrir OS Concluída';
        else if (isRejeitada) actionTitle = 'Reabrir OS Rejeitada';

        const doReopen = async (justification, dateOption = 'atualizar') => {
            try {
                const updateDate = (dateOption !== 'manter');
                if (item) {
                    item.status = 'Aberta';
                    item.rawStatus = 'Aberta';
                    item.normalizedStatus = 'aberto';
                    item.motivoAprovacao = '';
                    if (updateDate) {
                        const nowDate = new Date();
                        const nowIso = nowDate.toISOString();
                        item.dataLiberacao = nowDate;
                        if (item.rawRow) item.rawRow.data_liberacao = nowIso;
                    }
                    if (item.rawRow) item.rawRow.motivo_aprovacao = '';
                    if (item._originalModel) {
                        item._originalModel.rawStatus = 'Aberta';
                        item._originalModel.normalizedStatus = 'aberto';
                        item._originalModel.motivoAprovacao = '';
                        if (updateDate) {
                            item._originalModel.dataLiberacao = new Date();
                        }
                    }
                }
                const repo = new window.ChamadosRepository();
                await repo.updateStatus(protocol || osId, 'Aberta', justification, updateDate);
                if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
                
                if (window.auditoriaController && typeof window.auditoriaController.loadData === 'function') {
                    await window.auditoriaController.loadData();
                }
                if (window.painelController && typeof window.painelController.loadData === 'function') {
                    await window.painelController.loadData();
                }
                if (typeof window.carregarMapaOSsAbertas === 'function') {
                    await window.carregarMapaOSsAbertas(true);
                }
                if (typeof window.carregarDadosMapaOSs === 'function') {
                    await window.carregarDadosMapaOSs();
                }
                if (typeof window.applyCombinedFilters === 'function') {
                    window.applyCombinedFilters();
                }
            } catch(err) {
                window.showAlertModal('Erro ao reabrir a Ordem de Serviço: ' + (err.message || err));
            }
        };

        if (typeof window.showConfirmModal === 'function') {
            window.showConfirmModal({
                title: actionTitle,
                message: `Deseja realmente reabrir a Ordem de Serviço <strong class="text-on-surface font-bold">#${protocol}</strong>?<br>Seu status voltará para <strong class="text-emerald-700 font-bold">Em aberto</strong>.`,
                icon: 'undo',
                iconBgClass: 'bg-blue-100 text-blue-700',
                confirmBtnClass: 'bg-blue-600 hover:bg-blue-700 text-white',
                confirmText: 'Reabrir OS',
                showJustification: true,
                requireJustification: true,
                showDateOption: true,
                onConfirm: doReopen
            });
        } else {
            let just = null;
            while (just === null || just.trim() === '') {
                just = await window.showPromptModal(`Justificativa obrigatória para reabrir a OS #${protocol}:`);
                if (just === null) return;
            }
            const updateDateChoice = await window.showConfirmModal('Deseja atualizar a data de abertura para a data de hoje?\n\n[OK] Sim, atualizar data\n[Cancelar] Não, manter data original');
            doReopen(just.trim(), updateDateChoice ? 'atualizar' : 'manter');
        }
    };
}

if (typeof window.alterarPrioridadeOS !== 'function') {
    window.alterarPrioridadeOS = async function(osId, targetPriority = 'Urgente') {
        const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.auditoriaController ? window.auditoriaController.chamadosList : []) || (window.painelController ? window.painelController.chamadosList : []) || []);
        const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
        const protocol = item ? item.protocolo : osId;
        const isTargetUrgente = (targetPriority === 'Urgente');

        const doPrioritize = async () => {
            try {
                if (item) {
                    item.prioridade = targetPriority;
                    if (item._originalModel) item._originalModel.prioridade = targetPriority;
                }
                if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
                
                const repo = new window.ChamadosRepository();
                await repo.updatePriority(protocol || osId, targetPriority);
                
                if (window.auditoriaController && typeof window.auditoriaController.loadData === 'function') {
                    await window.auditoriaController.loadData();
                }
                if (window.painelController && typeof window.painelController.loadData === 'function') {
                    await window.painelController.loadData();
                }
                if (typeof window.applyCombinedFilters === 'function') {
                    window.applyCombinedFilters();
                }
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
}

if (typeof window.cancelarOSAdmin !== 'function') {
    window.cancelarOSAdmin = async function(osId) {
        const list = (window.chamadosListCache || window.dadosOSsAbertasCache || (window.auditoriaController ? window.auditoriaController.chamadosList : []) || (window.painelController ? window.painelController.chamadosList : []) || []);
        const item = list.find(c => String(c.protocolo || "").toUpperCase() === String(osId || "").toUpperCase() || String(c.id || "") === String(osId));
        const protocol = item ? item.protocolo : osId;

        const doCancel = async (justification) => {
            try {
                const repo = new window.ChamadosRepository();
                await repo.updateStatus(protocol || osId, 'Cancelada', justification);
                if (typeof window.fecharDetalhesOSModal === 'function') window.fecharDetalhesOSModal();
                
                if (window.auditoriaController && typeof window.auditoriaController.loadData === 'function') {
                    await window.auditoriaController.loadData();
                }
                if (window.painelController && typeof window.painelController.loadData === 'function') {
                    await window.painelController.loadData(true);
                }
                if (typeof window.applyCombinedFilters === 'function') {
                    window.applyCombinedFilters();
                }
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
            let just = await window.showPromptModal(`Justificativa obrigatória para cancelar a OS #${protocol}:`);
            if (just && just.trim()) {
                doCancel(just.trim());
            }
        }
    };
}

// Instantiate controller globally
window.AuditoriaController = AuditoriaController;
})();

function bootAuditoriaController() {
    if (!window.auditoriaController) {
        window.auditoriaController = new window.AuditoriaController();
    }
    // Apenas inicializa a auditoria completa (carregamento das tabelas e bind de eventos) se estivermos na página de Auditoria
    const isAuditoriaPage = window.location.pathname.toLowerCase().includes('auditoria') || Boolean(document.getElementById('completed-services-table'));
    if (isAuditoriaPage && typeof window.auditoriaController.init === 'function') {
        window.auditoriaController.init();
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootAuditoriaController);
} else {
    bootAuditoriaController();
}

