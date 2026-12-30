(function() {
    if (window.ChamadosService) return;

class ChamadosService {
    constructor(repository) {
        this.repository = repository || new window.ChamadosRepository();
    }

    /**
     * Loads list of Chamados, falling back to mock dataset if needed
     */
    async getChamadosList(forceRefresh = false) {
        const remoteChamados = await this.repository.fetchAllChamados(forceRefresh);
        if (remoteChamados && remoteChamados.length > 0) {
            return remoteChamados;
        }

        console.log('ℹ️ [ChamadosService] Nenhum registro retornado do Supabase. Carregando lista de demonstração...');
        return this.getMockChamados();
    }

    /**
     * Calculates KPI metrics from list of Chamados
     */
    calculateMetrics(chamadosList = []) {
        const totalOS = chamadosList.length;
        let emAbertoCount = 0;
        let concluidaCount = 0;
        let totalResolutionTimeMs = 0;
        let resolvedCountWithDates = 0;

        chamadosList.forEach(item => {
            const status = item.normalizedStatus;
            if (status === 'aberto' || status === 'em_andamento' || status === 'pendente') {
                emAbertoCount++;
            } else if (status === 'concluida') {
                concluidaCount++;
                const dtInicio = item.dataLiberacao || item.dataAbertura;
                if (dtInicio && item.dataConclusao) {
                    const diffMs = item.dataConclusao.getTime() - dtInicio.getTime();
                    if (diffMs > 0) {
                        totalResolutionTimeMs += diffMs;
                        resolvedCountWithDates++;
                    }
                }
            }
        });

        const completionRate = totalOS > 0 ? Math.round((concluidaCount / totalOS) * 100) : 0;
        
        let avgDays = 2.4;
        if (resolvedCountWithDates > 0) {
            avgDays = (totalResolutionTimeMs / (1000 * 60 * 60 * 24 * resolvedCountWithDates)).toFixed(1);
        }

        return {
            totalOS: totalOS.toLocaleString('pt-BR'),
            emAberto: emAbertoCount,
            concluidas: concluidaCount,
            completionRate: `${completionRate}%`,
            avgResolutionDays: avgDays
        };
    }

    /**
     * Filters chamados list based on active UI filter criteria and returns both items and match metadata.
     */
    filterChamadosWithMeta(chamadosList, filters = {}) {
        const { search, smartSearch, protocol, protocolPrefix, datePredicate, problem, status } = filters;
        const isManutentor = typeof window !== 'undefined' && Boolean(window.isManutentorView);
        const engine = typeof window !== 'undefined' ? window.SmartSearchEngine : null;

        const hasSmartChips = Boolean(smartSearch && Array.isArray(smartSearch.chips) && smartSearch.chips.length > 0);
        const hasSmartLive = Boolean(smartSearch && smartSearch.liveText && String(smartSearch.liveText).trim().length > 0);
        const isSmartActive = Boolean(engine && (hasSmartChips || hasSmartLive));
        const hasStatusChip = Boolean(hasSmartChips && smartSearch.chips.some(c =>
            c.mode === 'status' ||
            (c.mode === 'auto' && engine && typeof engine.extractCompositeClauses === 'function' && engine.extractCompositeClauses(c.value).hasStatusClause)
        ));
        const hasLegacySearch = Boolean(!isSmartActive && search && String(search).trim().length > 0);

        let bypassColumnStatus = false;
        if (isSmartActive) {
            if (hasStatusChip) {
                bypassColumnStatus = true;
            } else {
                const intent = hasSmartLive ? engine.detectQueryIntent(smartSearch.liveText, smartSearch.activeMode) : null;
                const isDirectStatusSearch = Boolean(intent && intent.detectedMode === 'status');
                bypassColumnStatus = isDirectStatusSearch || (smartSearch.includeAllStatuses !== false);
            }
        } else if (hasLegacySearch) {
            bypassColumnStatus = true;
        }

        const metaMap = new Map();
        const scoredResults = [];

        chamadosList.forEach(item => {
            // Manutentor view rule: Never show 'pendente' or 'bloqueada' OS
            const itemStatus = item.normalizedStatus || item.status;
            if (isManutentor && (itemStatus === 'pendente' || itemStatus === 'Pendente' || itemStatus === 'bloqueada' || itemStatus === 'Bloqueada')) {
                return;
            }

            let matchMeta = null;

            // Smart search filter
            if (isSmartActive) {
                matchMeta = engine.matchItem(item, smartSearch);
                if (!matchMeta.matched) return;
            } else if (search) {
                const cleanStr = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
                const term = cleanStr(search);
                const fmt = window.ChamadoModel ? window.ChamadoModel.formatLocationText : (v => String(v || ''));
                const matchProtocol = cleanStr(fmt(item.protocolo)).includes(term);
                const matchPlaqueta = cleanStr(fmt(item.plaquetaInicial)).includes(term);
                const matchAddress = cleanStr(fmt(item.endereco)).includes(term);
                const matchCoord = cleanStr(fmt(item.coordenadaInicial)).includes(term);
                const matchMunicipe = cleanStr(fmt(item.municipeNome)).includes(term);
                const matchOperador = cleanStr(item.operadorAbertura).includes(term) || cleanStr(item.operadorFinalizacao).includes(term);
                const matchStatus = cleanStr(item.statusBadgeLabel || item.normalizedStatus || item.rawStatus).includes(term);
                const matchPoints = Array.isArray(item.addressPointsIniciais) && item.addressPointsIniciais.some(pt => cleanStr(pt).includes(term));
                const matchProblem = cleanStr(item.problemaInicial).includes(term) || cleanStr(item.problemaEncontrado).includes(term);
                const matchPlaquetaFin = cleanStr(fmt(item.plaquetaFinal)).includes(term);
                const matchPraca = cleanStr(fmt(item.pracaNome)).includes(term);
                if (!matchProtocol && !matchPlaqueta && !matchPlaquetaFin && !matchAddress && !matchPraca && !matchCoord && !matchMunicipe && !matchOperador && !matchStatus && !matchProblem && !matchPoints) return;
            }

            // Protocol prefix filter (Praça 'P' / Viária 'I')
            if (protocolPrefix) {
                const pref = protocolPrefix.toUpperCase().trim();
                const prot = String(item.protocolo || '').trim().toUpperCase();
                if (!prot.startsWith(pref)) return;
            }

            // Protocol specific column search
            if (protocol) {
                const pTerm = protocol.toLowerCase().trim();
                const fmt = window.ChamadoModel ? window.ChamadoModel.formatLocationText : (v => String(v || ''));
                if (!fmt(item.protocolo).toLowerCase().includes(pTerm)) return;
            }

            // Date predicate filter (casa por data de liberação OU data de abertura)
            if (typeof datePredicate === 'function') {
                const matchLib = item.dataLiberacao ? datePredicate(item.dataLiberacao) : false;
                const matchAb = item.dataAbertura ? datePredicate(item.dataAbertura) : false;
                if (!matchLib && !matchAb) return;
            }

            // Problem filter
            if (problem && problem !== 'all') {
                if (Array.isArray(problem)) {
                    if (problem.length === 0) return;
                    if (!problem.includes('all') && !problem.includes(item.problemSelectValue)) return;
                } else if (item.problemSelectValue !== problem) {
                    return;
                }
            }

            // Status filter
            if (!bypassColumnStatus && status && status !== 'all') {
                if (Array.isArray(status)) {
                    if (status.length === 0) return;
                    if (!status.includes('all') && !status.includes(item.normalizedStatus)) return;
                } else if (item.normalizedStatus !== status) {
                    return;
                }
            }

            if (matchMeta) {
                metaMap.set(item.protocolo || item.id, matchMeta);
            }
            scoredResults.push({ item, score: matchMeta ? matchMeta.score : 0 });
        });

        if (isSmartActive && scoredResults.length > 1) {
            scoredResults.sort((a, b) => b.score - a.score);
        }

        return {
            items: scoredResults.map(r => r.item),
            metaMap,
            bypassColumnStatus,
            isSmartActive
        };
    }

    /**
     * Filters chamados list based on active UI filter criteria
     */
    filterChamados(chamadosList, filters = {}) {
        return this.filterChamadosWithMeta(chamadosList, filters).items;
    }

    /**
     * Maps UI action status to Database string and updates Supabase
     */
    async changeChamadoStatus(id, newUIStatus, justification = '', updateDate = true, extraOptions = {}) {
        const dbStatusMap = {
            'aberto': 'Aberta',
            'bloqueada': 'Bloqueada',
            'em_andamento': 'Em Andamento',
            'concluida': 'Concluída',
            'cancelada': 'Cancelada',
            'rejeitada': 'Rejeitada',
            'pendente': 'Pendente'
        };

        const dbStatus = dbStatusMap[newUIStatus] || 'Aberta';
        return await this.repository.updateStatus(id, dbStatus, justification, updateDate, extraOptions);
    }

    /**
     * Updates audit status ('Concluída' or 'Pendente') in Supabase
     */
    async changeAuditoriaStatus(id, newAuditoriaStatus) {
        return await this.repository.updateStatusAuditoria(id, newAuditoriaStatus);
    }

    /**
     * Updates materials for an OS protocol or ID (with optional fechamentoId and numFechamento)
     */
    async updateMaterial(protocoloOrId, novosMateriais, fechamentoId = null, numFechamento = null, historicoSessoesAtualizado = null, origemTela = null) {
        return await this.repository.updateMaterial(protocoloOrId, novosMateriais, fechamentoId, numFechamento, historicoSessoesAtualizado, origemTela);
    }

    /**
     * Busca uma OS por ID ou Protocolo via repositório
     */
    async getChamadoById(protocoloOrId) {
        return await this.repository.fetchById(protocoloOrId);
    }

    /**
     * Alterna a marcação de 'desconsiderada' para uma sessão de praça e salva no banco
     * @param {string|number} protocoloOrId
     * @param {number} numeroSessao
     * @param {boolean} desconsiderar
     * @param {string} [motivo='']
     * @param {string} [origemTela='Painel']
     */
    async alternarDesconsiderarSessao(protocoloOrId, numeroSessao, desconsiderar, motivo = '', origemTela = 'Painel') {
        const chamado = await this.getChamadoById(protocoloOrId);
        if (!chamado) throw new Error('OS não encontrada');

        let rawSessoes = chamado.historicoSessoes || chamado.historico_sessoes || [];
        if (typeof rawSessoes === 'string') {
            try { rawSessoes = JSON.parse(rawSessoes); } catch(e) { rawSessoes = []; }
        }
        if (!Array.isArray(rawSessoes)) {
            rawSessoes = Object.values(rawSessoes || {});
        }

        const getUsuarioAtual = () => {
            if (window.AuthGuard && typeof window.AuthGuard.getUsuarioAtual === 'function') {
                return window.AuthGuard.getUsuarioAtual();
            }
            if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
                const p = window.AuthGuard._cachedAuthData.profile;
                const u = window.AuthGuard._cachedAuthData.user;
                if (p && p.nome) return p.nome;
                if (u?.user_metadata?.full_name) return u.user_metadata.full_name;
                if (u?.user_metadata?.name) return u.user_metadata.name;
                if (p && p.email) return p.email;
                if (u?.email) return u.email;
            }
            if (window.currentUserName) return window.currentUserName;
            return localStorage.getItem('usuario_nome') || localStorage.getItem('user_nome') || localStorage.getItem('user_email') || 'Administrador';
        };

        const usuarioAtual = getUsuarioAtual();
        const numTarget = parseInt(numeroSessao, 10);

        let encontrada = false;
        const sessoesAtualizadas = rawSessoes.map((s, idx) => {
            const currentNum = parseInt(s.numero || (idx + 1), 10);
            if (currentNum === numTarget) {
                encontrada = true;
                return {
                    ...s,
                    numero: currentNum,
                    desconsiderada: Boolean(desconsiderar),
                    desconsiderada_em: desconsiderar ? new Date().toISOString() : null,
                    desconsiderada_por: desconsiderar ? usuarioAtual : null,
                    motivo_desconsideracao: desconsiderar ? (motivo || null) : null
                };
            }
            return s;
        });

        if (!encontrada) {
            throw new Error(`Sessão #${numeroSessao} não foi localizada no histórico.`);
        }

        const resultado = await this.repository.updateHistoricoSessoes(protocoloOrId, sessoesAtualizadas, {
            numeroSessao: numTarget,
            desconsiderar: Boolean(desconsiderar),
            motivo: motivo,
            usuario: usuarioAtual,
            origemTela: origemTela
        });

        // Encaminha notificação in-app para a equipe de manutentores
        if (window.NotificacoesService && typeof window.NotificacoesService.criarNotificacao === 'function') {
            const protocoloReal = String(chamado.protocolo || protocoloOrId || '').replace(/^#/, '').trim();
            const motivoLimpo = String(motivo || '').trim();
            const tituloNotif = desconsiderar
                ? `Sessão #${numTarget} desconsiderada`
                : `Sessão #${numTarget} reconsiderada`;
            const mensagemNotif = desconsiderar
                ? `A Sessão #${numTarget} da OS #${protocoloReal} foi desconsiderada (${origemTela}).${motivoLimpo ? ` Motivo: ${motivoLimpo}` : ''}`
                : `A Sessão #${numTarget} da OS #${protocoloReal} foi reconsiderada (${origemTela}) e voltou a contar na medição.`;

            window.NotificacoesService.criarNotificacao({
                tipo: desconsiderar ? 'sessao_desconsiderada' : 'sessao_reconsiderada',
                titulo: tituloNotif,
                mensagem: mensagemNotif,
                severidade: desconsiderar ? 'warning' : 'success',
                destinatarioRole: 'manutentor',
                protocolo: protocoloReal,
                linkDestino: `Painel-Manutentor.html?protocolo=${encodeURIComponent(protocoloReal)}`,
                autorNome: usuarioAtual,
                metadata: {
                    entidade: 'sessao',
                    numero: numTarget,
                    desconsiderar: Boolean(desconsiderar),
                    motivo: motivoLimpo || null,
                    origem_tela: origemTela
                }
            });
        }

        return resultado;
    }

    /**
     * Alterna a flag de desconsideração de um fechamento de OS (tabela fechamentos_os)
     * @param {string|number} fechamentoId
     * @param {string} protocolo
     * @param {number|string} numeroFechamento
     * @param {boolean} desconsiderar
     * @param {string} [motivo='']
     * @param {string} [origemTela='Painel']
     */
    async alternarDesconsiderarFechamento(fechamentoId, protocolo, numeroFechamento, desconsiderar, motivo = '', origemTela = 'Painel') {
        let usuarioAtual = 'Administrador';
        if (window.AuthGuard && typeof window.AuthGuard.getUsuarioAtual === 'function') {
            usuarioAtual = window.AuthGuard.getUsuarioAtual();
        } else if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
            const p = window.AuthGuard._cachedAuthData.profile;
            const u = window.AuthGuard._cachedAuthData.user;
            usuarioAtual = p?.nome || u?.user_metadata?.full_name || u?.user_metadata?.name || p?.email || u?.email || 'Administrador';
        } else {
            usuarioAtual = window.currentUserName || localStorage.getItem('usuario_nome') || localStorage.getItem('user_nome') || localStorage.getItem('user_email') || 'Administrador';
        }

        const resultado = await this.repository.alternarDesconsiderarFechamento(
            fechamentoId,
            protocolo,
            Boolean(desconsiderar),
            motivo,
            {
                numeroFechamento: numeroFechamento,
                usuario: usuarioAtual,
                origemTela: origemTela
            }
        );

        // Encaminha notificação in-app para a equipe de manutentores
        if (window.NotificacoesService && typeof window.NotificacoesService.criarNotificacao === 'function') {
            const protocoloReal = String(protocolo || '').replace(/^#/, '').trim();
            const numFech = numeroFechamento || 1;
            const motivoLimpo = String(motivo || '').trim();
            const tituloNotif = desconsiderar
                ? `Fechamento #${numFech} desconsiderado`
                : `Fechamento #${numFech} reconsiderado`;
            const mensagemNotif = desconsiderar
                ? `O Fechamento #${numFech} da OS #${protocoloReal} foi desconsiderado (${origemTela}).${motivoLimpo ? ` Motivo: ${motivoLimpo}` : ''}`
                : `O Fechamento #${numFech} da OS #${protocoloReal} foi reconsiderado (${origemTela}) e voltou a contar na medição.`;

            window.NotificacoesService.criarNotificacao({
                tipo: desconsiderar ? 'fechamento_desconsiderado' : 'fechamento_reconsiderado',
                titulo: tituloNotif,
                mensagem: mensagemNotif,
                severidade: desconsiderar ? 'warning' : 'success',
                destinatarioRole: 'manutentor',
                protocolo: protocoloReal,
                linkDestino: `Painel-Manutentor.html?protocolo=${encodeURIComponent(protocoloReal)}`,
                autorNome: usuarioAtual,
                metadata: {
                    entidade: 'fechamento',
                    fechamento_id: fechamentoId,
                    numero: numFech,
                    desconsiderar: Boolean(desconsiderar),
                    motivo: motivoLimpo || null,
                    origem_tela: origemTela
                }
            });
        }

        return resultado;
    }

    /**
     * Registra uma nova observação/apontamento no histórico da OS (logs_protocolos)
     * @param {string} protocolo
     * @param {string} observacao
     * @param {string} [origemTela='Painel']
     */
    async adicionarObservacaoOS(protocolo, observacao, origemTela = 'Painel') {
        const obsTexto = String(observacao || '').trim();
        if (!protocolo) {
            throw new Error('Protocolo da OS não informado.');
        }
        if (!obsTexto) {
            throw new Error('O texto da observação não pode ficar vazio.');
        }

        const isPraca = String(protocolo).trim().toUpperCase().startsWith('P');
        const tabelaOrigem = isPraca ? 'ordens_servico_pracas' : 'ordens_servico';

        if (window.LogsRepository) {
            const logsRepo = typeof window.LogsRepository === 'function' ? new window.LogsRepository() : window.LogsRepository;
            return await logsRepo.registrarLog({
                protocolo: String(protocolo).trim(),
                tabelaOrigem: tabelaOrigem,
                tipoAcao: 'OBSERVACAO',
                descricao: obsTexto,
                origemTela: origemTela
            });
        }
        console.warn('⚠️ [ChamadosService] LogsRepository não encontrado para registrar observação.');
        return null;
    }

    /**
     * Loads list of Chamados for Auditoria, including vw_auditoria_chamados view metrics
     */
    async getAuditoriaChamadosList() {
        const remoteChamados = await this.repository.fetchAuditoriaChamados();
        if (remoteChamados && remoteChamados.length > 0) {
            return remoteChamados;
        }

        console.log('ℹ️ [ChamadosService] Nenhum registro retornado do Supabase para Auditoria. Carregando lista de demonstração...');
        return this.getMockAuditoriaChamados();
    }

    /**
     * Busca histórico remoto de reparos por plaqueta para análise dinâmica de reincidência dentro da garantia
     */
    async getHistoricoReincidenciaPlaquetas(plaquetas = [], dataCorteIso = null) {
        return this.repository.fetchHistoricoReincidenciaPlaquetas(plaquetas, dataCorteIso);
    }

    /**
     * Busca paginada de Serviços Finalizados (Viário) para a tabela de Auditoria
     */
    async getCompletedViariaChamadosPaged(params = {}) {
        if (this.repository && typeof this.repository.fetchCompletedViariaChamadosPaged === 'function') {
            return await this.repository.fetchCompletedViariaChamadosPaged(params);
        }
        return { data: [], total: 0, page: 1, pageSize: params.pageSize || 20, totalPages: 1 };
    }

    /**
     * Calculates Auditoria KPI metrics from list of Chamados
     */
    calculateAuditoriaMetrics(chamadosList = []) {
        const totalAuditadas = chamadosList.length;
        let comDivergencias = 0;
        let emConformidade = 0;

        chamadosList.forEach(item => {
            if (item.hasDivergence) {
                comDivergencias++;
            } else {
                emConformidade++;
            }
        });

        const conformityRate = totalAuditadas > 0 ? ((emConformidade / totalAuditadas) * 100).toFixed(1) : '100.0';

        return {
            totalAuditadas: totalAuditadas.toLocaleString('pt-BR'),
            comDivergencias: comDivergencias,
            emConformidade: emConformidade,
            conformityRate: `${conformityRate}%`
        };
    }

    /**
     * Fallback mock dataset based on chamados_rows.csv structure
     */
    getMockChamados() {
        const mockRows = [
            { id: '1', protocolo: 'PC304KQ120826', data_abertura: '2026-08-07', data_conclusao: '2026-08-07T16:30:00Z', status: 'Concluída', prioridade: 'Normal', operador: 'Adriano', municipe_nome: 'Alexandre Medeiros', plaqueta_inicial: 'C0045', problema_inicial: 'Outro', qtd_inicial: 1, endereco: 'Praça Central de Araraquara', material_utilizado: 'Lâmpada LED 50W (x4), Reator 70W (x2)', historico_sessoes: [ { numero: 1, status: 'ENCERRADA', inicio: '2026-08-07T08:00:00Z', fim: '2026-08-07T10:30:00Z', duracao_minutos: 150, qtd_eletricistas: 2, tecnico: 'Adriano' }, { numero: 2, status: 'ENCERRADA', inicio: '2026-08-07T13:00:00Z', fim: '2026-08-07T15:00:00Z', duracao_minutos: 120, qtd_eletricistas: 2, tecnico: 'Adriano' } ] },
            { id: '2', protocolo: 'OS-2023-002', data_abertura: '2026-08-06', data_conclusao: '2026-08-06T11:00:00Z', status: 'Concluída', prioridade: 'Normal', operador: 'Ana', municipe_nome: 'Pma', plaqueta_inicial: 'F884', problema_inicial: 'Outro', qtd_inicial: 1, endereco: 'Rua das Flores, 123', material_utilizado: 'Fotocélula 100W, Cabo 10mm (x10)' },
            { id: '3', protocolo: 'IP1SBV0270726', data_abertura: '2026-08-10', status: 'Aberta', prioridade: 'Normal', operador: 'Igor', municipe_nome: 'Igor', plaqueta_inicial: 'C0011', problema_inicial: 'Lâmpada queimada', qtd_inicial: 1, endereco: 'C0011 - Av. Bento de Abreu' },
            { id: '4', protocolo: 'OS-2023-004', data_abertura: '2026-08-10', status: 'Aberta', prioridade: 'Normal', operador: 'Adriano', municipe_nome: 'Roberto Borges', plaqueta_inicial: 'C0010', problema_inicial: 'Lâmpada queimada', qtd_inicial: 4, endereco: 'C0010 - Av. Brasil, 500' },
            { id: '5', protocolo: 'OS-2023-001', data_abertura: '2026-08-05', status: 'Cancelada', prioridade: 'Normal', operador: 'Flavia', municipe_nome: 'Genesio Luiz', plaqueta_inicial: 'F6433', problema_inicial: 'Lâmpada quebrada', qtd_inicial: 1, endereco: 'Rua São José, 45' }
        ];

        return mockRows.map(row => {
            const ModelClass = (typeof window !== 'undefined' && window.ChamadoModel) ? window.ChamadoModel : (typeof ChamadoModel !== 'undefined' ? ChamadoModel : null);
            if (ModelClass && typeof ModelClass.fromRow === 'function') return ModelClass.fromRow(row);
            if (ModelClass && typeof ModelClass === 'function') return new ModelClass(row);
            return row;
        });
    }

    /**
     * Fallback mock dataset for Auditoria with audit view structures
     */
    getMockAuditoriaChamados() {
        const mockRows = [
            {
                id: '1', protocolo: 'OS-2023-003', data_abertura: '2026-08-09', data_conclusao: '2026-08-10T14:30:00Z', status: 'Concluída', operador: 'Adriano',
                plaqueta_inicial: 'C0045', plaqueta_final: 'C0048', problema_inicial: 'Lâmpada queimada', problema_encontrado: 'Outro',
                qtd_inicial: 1, qtd_final: 1, endereco: 'C0045 - Av. Principal',
                coordenada_inicial: '-21.81607, -48.13919', coordenada_reparo: '-21.81750, -48.14020',
                material_utilizado: 'Reator 70W, Lâmpada LED',
                audit: {
                    problema_divergente: false, plaqueta_divergente: true, quantidade_divergente: false,
                    distancia_acima_100m: false, outra_plaqueta_proxima: false, outro_reparo_no_mes: false,
                    precisa_anexar_foto: false, anexo_faltante: false, material_divergente: true, problema_externo: false
                }
            },
            {
                id: '2', protocolo: 'OS-2023-002', data_abertura: '2026-08-06', data_conclusao: '2026-08-07T10:15:00Z', status: 'Concluída', operador: 'Ana',
                plaqueta_inicial: 'PLQ-88492', plaqueta_final: 'PLQ-88492', problema_inicial: 'Acesa dia', problema_encontrado: 'Acesa dia',
                qtd_inicial: 1, qtd_final: 1, endereco: 'Rua das Flores, 123',
                coordenada_inicial: '-21.81607, -48.13919', coordenada_reparo: '-21.81607, -48.13919',
                material_utilizado: 'Fotocélula 100W',
                audit: {
                    problema_divergente: false, plaqueta_divergente: false, quantidade_divergente: false,
                    distancia_acima_100m: false, outra_plaqueta_proxima: false, outro_reparo_no_mes: false,
                    precisa_anexar_foto: false, anexo_faltante: false, material_divergente: false, problema_externo: false
                }
            },
            {
                id: '3', protocolo: 'OS-2023-001', data_abertura: '2026-08-05', data_conclusao: '2026-08-06T16:45:00Z', status: 'Concluída', operador: 'Igor',
                plaqueta_inicial: 'PLQ-10492', plaqueta_final: 'PLQ-10492', problema_inicial: 'Lâmpada queimada', problema_encontrado: 'Lâmpada queimada',
                qtd_inicial: 2, qtd_final: 1, endereco: 'C0011 - Praça Central',
                coordenada_inicial: '-21.81000, -48.13000', coordenada_reparo: '-21.81250, -48.13300',
                material_utilizado: 'Lâmpada LED 50W',
                audit: {
                    problema_divergente: true, plaqueta_divergente: false, quantidade_divergente: true,
                    distancia_acima_100m: true, outra_plaqueta_proxima: false, outro_reparo_no_mes: false,
                    precisa_anexar_foto: false, anexo_faltante: false, material_divergente: false, problema_externo: false
                }
            },
            {
                id: '4', protocolo: 'IP1SBV0270726', data_abertura: '2026-08-10', data_conclusao: '2026-08-11T09:00:00Z', status: 'Concluída', operador: 'Roberto',
                plaqueta_inicial: 'C0010', plaqueta_final: 'C0010', problema_inicial: 'Outro', problema_encontrado: 'Outro',
                qtd_inicial: 1, qtd_final: 1, endereco: 'Av. Brasil, 500',
                coordenada_inicial: '-21.81111, -48.13111', coordenada_reparo: '-21.81111, -48.13111',
                material_utilizado: 'Cabo 10mm, Conector',
                audit: {
                    problema_divergente: false, plaqueta_divergente: false, quantidade_divergente: false,
                    distancia_acima_100m: false, outra_plaqueta_proxima: true, outro_reparo_no_mes: true,
                    precisa_anexar_foto: true, anexo_faltante: true, material_divergente: false, problema_externo: true
                }
            }
        ];

        return mockRows.map(row => {
            const ModelClass = (typeof window !== 'undefined' && window.ChamadoModel) ? window.ChamadoModel : (typeof ChamadoModel !== 'undefined' ? ChamadoModel : null);
            if (ModelClass && typeof ModelClass.fromRow === 'function') return ModelClass.fromRow(row);
            if (ModelClass && typeof ModelClass === 'function') return new ModelClass(row);
            return row;
        });
    }
}

window.ChamadosService = ChamadosService;
})();
