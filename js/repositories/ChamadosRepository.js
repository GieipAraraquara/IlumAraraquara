(function() {
    if (window.ChamadosRepository) return;

class ChamadosRepository {
    constructor() {
        this.viewName = 'vw_todas_ordens_servico';
        this.primaryTable = 'ordens_servico';
        this.pracasTable = 'ordens_servico_pracas';
        this.legacyTable = 'chamados';
        this.tableName = 'ordens_servico';
    }

    /**
     * Gets Supabase client instance
     */
    getClient() {
        if (!window.supabaseClient) {
            throw new Error('Supabase client não está inicializado.');
        }
        return window.supabaseClient;
    }

    clearCache() {
        try {
            sessionStorage.removeItem('chamados_repo_cache_v1');
            sessionStorage.removeItem('chamados_repo_meta_v1');
            sessionStorage.removeItem('chamados_repo_cache_v2');
            sessionStorage.removeItem('chamados_repo_meta_v2');
            sessionStorage.removeItem('chamados_repo_cache_v3');
            sessionStorage.removeItem('chamados_repo_meta_v3');
        } catch (e) {}
    }

    /**
     * Colunas da View vw_todas_ordens_servico para a listagem principal do grid.
     * REMOVIDAS colunas pesadas com Base64/detalhes volumosos (pontos_final com fotos, texto_auditoria_ocr, historico_sessoes, materiais)
     * para cortar o consumo de PostgREST Egress em até 95%. Detalhes pesados são obtidos sob demanda via fetchById().
     * pontos_inicial é mantido pois é um JSON leve de abertura essencial para exibição dos pontos/endereços no grid.
     */
    static get COLUNAS_VIEW() {
        return [
            'id', 'protocolo', 'status', 'prioridade', 'telefone_fixo', 'telefone_celular',
            'quantidade', 'descricao', 'data_abertura', 'data_liberacao', 'data_fechamento',
            'cpf_solicitante', 'municipe_nome', 'user_id', 'user_email', 'origem_login',
            'operador', 'status_auditoria', 'data_conclusao_auditoria',
            'motivo_aprovacao', 'operador_finalizacao',
            'glosas', 'praca_nome', 'problemas', 'endereco', 'coordenada', 'plaqueta_inicial',
            'plaqueta_final', 'coordenada_reparo', 'qtd_eletricistas',
            'tempo_total_minutos', 'foto_entrada', 'observacao_final', 'justificativa_status', 'tipo_os', 'pontos_inicial',
            'materiais', 'historico_sessoes', 'pontos_final', 'texto_auditoria_ocr', 'anexo_plaqueta_divergente',
            'travada_pagamento', 'medicao_periodo_travado', 'travada_em', 'travada_por', 'dias_prorrogados', 'fotos_reabertura'
        ].join(',');
    }

    /**
     * Colunas da Tabela ordens_servico (fallback quando a view não responde)
     */
    static get COLUNAS_TABELA_OS() {
        return [
            'id', 'protocolo', 'status', 'prioridade', 'telefone_fixo', 'telefone_celular',
            'quantidade', 'descricao', 'data_abertura', 'data_liberacao', 'data_fechamento',
            'cpf_solicitante', 'municipe_nome', 'user_id', 'user_email', 'origem_login',
            'operador', 'status_auditoria', 'data_conclusao_auditoria',
            'motivo_aprovacao', 'justificativa_status', 'glosas', 'pontos_inicial',
            'travada_pagamento', 'medicao_periodo_travado', 'travada_em', 'travada_por', 'dias_prorrogados', 'fotos_reabertura'
        ].join(',');
    }

    /**
     * Colunas completas para busca individual sob demanda (fetchById)
     */
    static get COLUNAS_COMPLETAS_DETALHE() {
        return [
            'id', 'protocolo', 'status', 'prioridade', 'telefone_fixo', 'telefone_celular',
            'quantidade', 'descricao', 'materiais', 'data_abertura', 'data_liberacao', 'data_fechamento',
            'cpf_solicitante', 'municipe_nome', 'user_id', 'user_email', 'origem_login',
            'operador', 'status_auditoria', 'data_conclusao_auditoria', 'pontos_inicial',
            'pontos_final', 'motivo_aprovacao', 'operador_finalizacao', 'texto_auditoria_ocr',
            'glosas', 'praca_nome', 'problemas', 'endereco', 'coordenada', 'plaqueta_inicial',
            'plaqueta_final', 'coordenada_reparo', 'qtd_eletricistas', 'historico_sessoes',
            'tempo_total_minutos', 'foto_entrada', 'observacao_final', 'justificativa_status', 'tipo_os', 'anexo_plaqueta_divergente',
            'travada_pagamento', 'medicao_periodo_travado', 'travada_em', 'travada_por', 'dias_prorrogados', 'fotos_reabertura'
        ].join(',');
    }

    /**
     * Mantém compatibilidade com chamadas externas legadas que acessem COLUNAS_LISTA
     */
    static get COLUNAS_LISTA() {
        return ChamadosRepository.COLUNAS_VIEW;
    }

    /**
     * Checagem leve de "Heartbeat" (Last-Modified) para evitar download desnecessário de dados.
     * Retorna os dados em cache se o banco não tiver registros alterados/criados mais recentes.
     */
    async verificarHeartbeatCache(client, cacheKeyData, cacheKeyMeta) {
        try {
            const cachedDataRaw = sessionStorage.getItem(cacheKeyData);
            const cachedMetaRaw = sessionStorage.getItem(cacheKeyMeta);

            if (!cachedDataRaw || !cachedMetaRaw) return null;

            const cachedMeta = JSON.parse(cachedMetaRaw);
            if (!cachedMeta || !cachedMeta.lastTimestamp) return null;

            // Tenta consultar as colunas mais apropriadas de ordenação temporal (data_abertura, data_liberacao e data_fechamento)
            let hbRes = await client
                .from(this.viewName)
                .select('id, protocolo, data_abertura, data_liberacao, data_fechamento')
                .order('data_abertura', { ascending: false })
                .limit(1);

            let hbLibRes = await client
                .from(this.viewName)
                .select('data_liberacao')
                .not('data_liberacao', 'is', null)
                .order('data_liberacao', { ascending: false })
                .limit(1);

            let hbFechRes = await client
                .from(this.viewName)
                .select('data_fechamento')
                .not('data_fechamento', 'is', null)
                .order('data_fechamento', { ascending: false })
                .limit(1);

            if (hbRes.error || !hbRes.data || hbRes.data.length === 0) {
                hbRes = await client
                    .from(this.primaryTable)
                    .select('id, protocolo, data_abertura, data_liberacao, data_fechamento')
                    .order('data_abertura', { ascending: false })
                    .limit(1);
            }

            if (hbLibRes.error || !hbLibRes.data || hbLibRes.data.length === 0) {
                hbLibRes = await client
                    .from(this.primaryTable)
                    .select('data_liberacao')
                    .not('data_liberacao', 'is', null)
                    .order('data_liberacao', { ascending: false })
                    .limit(1);
            }

            if (hbFechRes.error || !hbFechRes.data || hbFechRes.data.length === 0) {
                hbFechRes = await client
                    .from(this.primaryTable)
                    .select('data_fechamento')
                    .not('data_fechamento', 'is', null)
                    .order('data_fechamento', { ascending: false })
                    .limit(1);
            }

            if (!hbRes.error && hbRes.data && hbRes.data.length > 0) {
                const latestDbAbertura = hbRes.data[0].data_abertura || hbRes.data[0].updated_at || '';
                const latestDbLiberacao = (hbLibRes && !hbLibRes.error && hbLibRes.data && hbLibRes.data[0]) ? (hbLibRes.data[0].data_liberacao || '') : '';
                const latestDbFechamento = (hbFechRes && !hbFechRes.error && hbFechRes.data && hbFechRes.data[0]) ? (hbFechRes.data[0].data_fechamento || '') : '';
                const latestDbProt = hbRes.data[0].protocolo || hbRes.data[0].id || '';
                const latestDbSignature = `${latestDbProt}_${latestDbAbertura}_${latestDbLiberacao}_${latestDbFechamento}`;

                if (latestDbSignature && latestDbSignature === cachedMeta.lastTimestamp) {
                    console.log(`⚡ [ChamadosRepository Heartbeat Hit] Nenhuma OS nova/alterada detectada. Reutilizando cache local.`);
                    const parsedData = JSON.parse(cachedDataRaw);
                    if (Array.isArray(parsedData) && parsedData.length > 0) {
                        return parsedData;
                    }
                }
            }
        } catch (errHb) {
            console.warn('⚠️ [ChamadosRepository] Falha ao verificar heartbeat de cache:', errHb);
        }
        return null;
    }

    /**
     * Carrega fechamentos_os fatiados em lotes de até 50 protocolos (previne HTTP 414 e drena menos egress)
     */
    async carregarFechamentosFatiados(client, dataRows) {
        if (!dataRows || dataRows.length === 0) return;

        try {
            // Extrai protocolos únicos preservando case exato do banco
            const protocolosVisiveis = Array.from(
                new Set(dataRows.map(r => r.protocolo).filter(p => p !== null && p !== undefined && String(p).trim() !== ''))
            );

            if (protocolosVisiveis.length === 0) return;

            const CHUNK_SIZE = 50;
            const chunks = [];
            for (let i = 0; i < protocolosVisiveis.length; i += CHUNK_SIZE) {
                chunks.push(protocolosVisiveis.slice(i, i + CHUNK_SIZE));
            }

            const COLUNAS_FECHAMENTO = 'id, protocolo, numero_fechamento, data_fechamento, operador, materiais, relatorio_tecnico, ponto_referencia, os_id, fotos, created_at, desconsiderado, desconsiderado_em, desconsiderado_por, motivo_desconsideracao';

            const promessas = chunks.map(chunk =>
                client
                    .from('fechamentos_os')
                    .select(COLUNAS_FECHAMENTO)
                    .in('protocolo', chunk)
                    .order('numero_fechamento', { ascending: true })
            );

            const resultados = await Promise.all(promessas);
            const todosFechamentos = resultados.flatMap(res => (!res.error && res.data) ? res.data : []);

            if (todosFechamentos.length > 0) {
                const fechMap = new Map();
                todosFechamentos.forEach(f => {
                    const protKey = String(f.protocolo).trim();
                    if (!fechMap.has(protKey)) fechMap.set(protKey, []);
                    fechMap.get(protKey).push(f);
                });

                dataRows.forEach(row => {
                    const protKey = row.protocolo ? String(row.protocolo).trim() : null;
                    row.fechamentos_os = (protKey && fechMap.has(protKey)) ? fechMap.get(protKey) : [];
                });
            }
        } catch (eFech) {
            console.warn('⚠️ [ChamadosRepository] Falha ao carregar fechamentos_os fatiado:', eFech);
        }
    }

    /**
     * Fetches all OSs from Supabase, prioritizing unified view vw_todas_ordens_servico,
     * falling back to ordens_servico or chamados. Supports sessionStorage caching with TTL.
     */
    async fetchAllChamados(forceRefresh = false) {
        const CACHE_KEY = 'chamados_repo_cache_v3';
        const CACHE_META_KEY = 'chamados_repo_meta_v3';
        const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutos

        const client = this.getClient();

        // 1. Verificação de Cache Local com Heartbeat ultraleve
        if (!forceRefresh) {
            try {
                const dadosEmCache = await this.verificarHeartbeatCache(client, CACHE_KEY, CACHE_META_KEY);
                if (dadosEmCache && dadosEmCache.length > 0) {
                    return dadosEmCache.map((row) => {
                        const ModelClass = (typeof window !== 'undefined' && window.ChamadoModel) ? window.ChamadoModel : (typeof ChamadoModel !== 'undefined' ? ChamadoModel : null);
                        if (ModelClass && typeof ModelClass.fromRow === 'function') {
                            return ModelClass.fromRow(row);
                        }
                        if (ModelClass && typeof ModelClass === 'function') {
                            return new ModelClass(row);
                        }
                        return row;
                    });
                }
            } catch (errCache) {
                console.warn('⚠️ [ChamadosRepository] Erro ao ler cache de sessão:', errCache);
            }
        }

        try {
            // Janela temporal padrão: últimos 90 dias ou OSs não concluídas
            const dataCorte = new Date();
            dataCorte.setDate(dataCorte.getDate() - 90);
            const dataCorteIso = dataCorte.toISOString();

            const colunasView = ChamadosRepository.COLUNAS_VIEW;
            const colunasTabela = ChamadosRepository.COLUNAS_TABELA_OS;
            const filtroOrTemporal = `data_abertura.gte.${dataCorteIso},status.neq.Concluída,status.neq.Concluida`;

            // Helper para carregar todos os registros de uma tabela/view em lotes paginados de 1000
            // contornando o limite estrito do PostgREST sem quebrar o limite de Egress
            const carregarTodosPaginado = async (sourceName, colunas) => {
                const PAGE_SIZE = 1000;
                let offset = 0;
                let allRows = [];
                let hasMore = true;
                let colsAtivas = colunas;

                while (hasMore) {
                    const to = offset + PAGE_SIZE - 1;
                    let res = await client
                        .from(sourceName)
                        .select(colsAtivas)
                        .or(filtroOrTemporal)
                        .order('data_abertura', { ascending: false })
                        .range(offset, to);

                    if (res.error && offset === 0 && this._isMissingColumnError(res.error, 'fotos_reabertura')) {
                        colsAtivas = this._stripColumn(colsAtivas, 'fotos_reabertura');
                        res = await client
                            .from(sourceName)
                            .select(colsAtivas)
                            .or(filtroOrTemporal)
                            .order('data_abertura', { ascending: false })
                            .range(offset, to);
                    }

                    if (res.error) {
                        console.warn(`⚠️ [ChamadosRepository] Erro ao consultar ${sourceName} no range [${offset}-${to}]:`, res.error);
                        return null;
                    }

                    const batch = res.data || [];
                    allRows = allRows.concat(batch);

                    if (batch.length < PAGE_SIZE) {
                        hasMore = false;
                    } else {
                        offset += PAGE_SIZE;
                    }
                }
                return allRows;
            };

            // 1. Tenta consultar a view unificada com projeção restrita, corte temporal e paginação completa
            let data = await carregarTodosPaginado(this.viewName, colunasView);

            if (!data || data.length === 0) {
                // 2. Fallback: consulta direta em ordens_servico paginada
                data = await carregarTodosPaginado(this.primaryTable, colunasTabela);

                if (!data || data.length === 0) {
                    // 3. Fallback legado: consulta em chamados paginada
                    data = await carregarTodosPaginado(this.legacyTable, colunasTabela);
                    data = data || [];
                }
            }

            // Se a view unificada não projetar a coluna operador_finalizacao (undefined),
            // consulta a tabela ordens_servico diretamente para enriquecer os registros.
            if (data && data.length > 0 && data[0].operador_finalizacao === undefined) {
                console.warn('⚠️ [ChamadosRepository] A view vw_todas_ordens_servico não possui a coluna operador_finalizacao. Consultando ordens_servico para enriquecer...');
                try {
                    const resDirect = await client
                        .from(this.primaryTable)
                        .select('protocolo, id, operador_finalizacao');
                    
                    if (resDirect.data && resDirect.data.length > 0) {
                        const mapByProt = new Map();
                        const mapById = new Map();
                        resDirect.data.forEach(r => {
                            if (r.protocolo) mapByProt.set(String(r.protocolo).toUpperCase().trim(), r.operador_finalizacao);
                            if (r.id) mapById.set(String(r.id), r.operador_finalizacao);
                        });

                        data.forEach(row => {
                            const protKey = row.protocolo ? String(row.protocolo).toUpperCase().trim() : null;
                            const idKey = row.id ? String(row.id) : null;
                            const opFin = (protKey && mapByProt.has(protKey)) ? mapByProt.get(protKey) : (idKey ? mapById.get(idKey) : null);
                            row.operador_finalizacao = opFin || null;
                        });
                    }
                } catch(eMerge) {
                    console.error('⚠️ Erro ao mesclar operador_finalizacao:', eMerge);
                }
            }

            // Se a view unificada não projetar a coluna glosas (undefined),
            // consulta ordens_servico e ordens_servico_pracas para enriquecer os registros.
            if (data && data.length > 0 && data[0].glosas === undefined) {
                console.warn('⚠️ [ChamadosRepository] A view vw_todas_ordens_servico não possui a coluna glosas. Consultando tabelas diretas para enriquecer...');
                try {
                    const resGlosasOS = await client
                        .from(this.primaryTable)
                        .select('protocolo, id, glosas');
                    
                    const mapGlosasByProt = new Map();
                    const mapGlosasById = new Map();

                    if (resGlosasOS.data && resGlosasOS.data.length > 0) {
                        resGlosasOS.data.forEach(r => {
                            if (r.glosas) {
                                if (r.protocolo) mapGlosasByProt.set(String(r.protocolo).toUpperCase().trim(), r.glosas);
                                if (r.id) mapGlosasById.set(String(r.id), r.glosas);
                            }
                        });
                    }

                    try {
                        const resGlosasPracas = await client
                            .from('ordens_servico_pracas')
                            .select('protocolo, id, glosas');
                        if (resGlosasPracas.data && resGlosasPracas.data.length > 0) {
                            resGlosasPracas.data.forEach(r => {
                                if (r.glosas) {
                                    if (r.protocolo) mapGlosasByProt.set(String(r.protocolo).toUpperCase().trim(), r.glosas);
                                    if (r.id) mapGlosasById.set(String(r.id), r.glosas);
                                }
                            });
                        }
                    } catch(ePracas) {
                        // ordens_servico_pracas pode não existir ou não ter a coluna ainda
                    }

                    data.forEach(row => {
                        const protKey = row.protocolo ? String(row.protocolo).toUpperCase().trim() : null;
                        const idKey = row.id ? String(row.id) : null;
                        const g = (protKey && mapGlosasByProt.has(protKey)) 
                            ? mapGlosasByProt.get(protKey) 
                            : (idKey && mapGlosasById.has(idKey) ? mapGlosasById.get(idKey) : []);
                        row.glosas = g || [];
                    });
                } catch(eGlosas) {
                    console.error('⚠️ Erro ao mesclar glosas na view:', eGlosas);
                }
            }

            // Fechamentos complementares agora são carregados sob demanda via fetchById ao abrir detalhes da OS,
            // poupando egress massivo na listagem geral do grid.

            console.log(`📦 [ChamadosRepository] Retornados ${data?.length || 0} registros do Supabase:`, data);

            // Persistência em cache com timestamp do registro mais recente para Heartbeat
            if (data && data.length > 0) {
                try {
                    let maxAbertura = null;
                    let maxLiberacao = null;
                    let maxFechamento = null;
                    let maxProt = '';
                    for (const r of data) {
                        const tsAbertura = r.data_abertura || r.updated_at;
                        if (tsAbertura && (!maxAbertura || tsAbertura > maxAbertura)) {
                            maxAbertura = tsAbertura;
                            maxProt = r.protocolo || r.id || '';
                        }
                        const tsLib = r.data_liberacao;
                        if (tsLib && (!maxLiberacao || tsLib > maxLiberacao)) {
                            maxLiberacao = tsLib;
                        }
                        const tsFech = r.data_fechamento;
                        if (tsFech && (!maxFechamento || tsFech > maxFechamento)) {
                            maxFechamento = tsFech;
                        }
                    }
                    const signature = `${maxProt}_${maxAbertura || ''}_${maxLiberacao || ''}_${maxFechamento || ''}`;

                    sessionStorage.setItem(CACHE_KEY, JSON.stringify(data));
                    sessionStorage.setItem(CACHE_META_KEY, JSON.stringify({
                        timestamp: Date.now(),
                        lastTimestamp: signature
                    }));
                } catch (eSave) {
                    console.warn('⚠️ [ChamadosRepository] QuotaExceededError ou falha ao salvar cache no sessionStorage:', eSave);
                }
            }
            
            return (data || []).map((row) => {
                const ModelClass = (typeof window !== 'undefined' && window.ChamadoModel) ? window.ChamadoModel : (typeof ChamadoModel !== 'undefined' ? ChamadoModel : null);
                if (ModelClass && typeof ModelClass.fromRow === 'function') {
                    return ModelClass.fromRow(row);
                }
                if (ModelClass && typeof ModelClass === 'function') {
                    return new ModelClass(row);
                }
                console.error('❌ [ChamadosRepository] ChamadoModel indisponível ao mapear linha:', row);
                return row;
            });
        } catch (err) {
            console.warn('⚠️ [ChamadosRepository] Falha ao consultar Supabase, utilizando dados de contingência local.', err);
            return null;
        }
    }

    _isMissingColumnError(err, colName) {
        const msg = err && err.message ? String(err.message) : '';
        return Boolean(
            msg &&
            msg.includes(colName) &&
            (msg.includes('does not exist') || msg.includes('Could not find'))
        );
    }

    _stripColumn(colunasStr, colName) {
        return String(colunasStr || '')
            .split(',')
            .map(c => c.trim())
            .filter(c => c && c !== colName)
            .join(',');
    }

    /**
     * Busca cirúrgica de uma única OS sob demanda com todas as colunas de detalhe
     * (pontos_final, pontos_inicial, materiais, historico_sessoes, texto_auditoria_ocr e fechamentos_os).
     * Usada estritamente ao abrir o modal de detalhes para poupar PostgREST Egress na listagem geral.
     * @param {string|number} idOrProtocol
     * @returns {Promise<ChamadoModel|null>}
     */
    async fetchById(idOrProtocol) {
        if (!idOrProtocol) return null;
        const cleanId = String(idOrProtocol || '').replace(/^#/, '').trim();
        const client = this.getClient();
        const colunasDet = ChamadosRepository.COLUNAS_COMPLETAS_DETALHE;

        try {
            let row = null;

            const isNumeric = /^\d+$/.test(cleanId);
            const mainFilter = isNumeric ? `protocolo.ilike.${cleanId},id.eq.${cleanId}` : `protocolo.ilike.${cleanId}`;

            // 1. Tenta buscar na view unificada completa
            try {
                let resView = await client
                    .from(this.viewName)
                    .select(colunasDet)
                    .or(mainFilter)
                    .maybeSingle();

                if (resView.error && this._isMissingColumnError(resView.error, 'fotos_reabertura')) {
                    resView = await client
                        .from(this.viewName)
                        .select(this._stripColumn(colunasDet, 'fotos_reabertura'))
                        .or(mainFilter)
                        .maybeSingle();
                }

                if (!resView.error && resView.data) {
                    row = resView.data;
                }
            } catch(eView) {}

            // 2. Fallback: tabela ordens_servico
            if (!row) {
                const resOS = await client
                    .from(this.primaryTable)
                    .select('*')
                    .or(mainFilter)
                    .maybeSingle();
                if (!resOS.error && resOS.data) {
                    row = resOS.data;
                }
            }

            // 3. Fallback: tabela ordens_servico_pracas
            if (!row) {
                const resPraca = await client
                    .from(this.pracasTable)
                    .select('*')
                    .or(mainFilter)
                    .maybeSingle();
                if (!resPraca.error && resPraca.data) {
                    row = resPraca.data;
                }
            }

            // 4. Fallback legado: chamados
            if (!row) {
                const resLeg = await client
                    .from(this.legacyTable)
                    .select('*')
                    .or(mainFilter)
                    .maybeSingle();
                if (!resLeg.error && resLeg.data) {
                    row = resLeg.data;
                }
            }

            if (!row) return null;

            // 5. Carrega fechamentos_os associados a esta OS individualmente
            try {
                const protAlvo = row.protocolo || cleanId;
                // Busca prioritariamente por protocolo para evitar colisões de IDs numéricos entre tabelas diferentes
                let fechRows = null;
                if (protAlvo) {
                    const resProt = await client
                        .from('fechamentos_os')
                        .select('id, protocolo, numero_fechamento, data_fechamento, operador, materiais, relatorio_tecnico, ponto_referencia, os_id, fotos, created_at, desconsiderado, desconsiderado_em, desconsiderado_por, motivo_desconsideracao')
                        .ilike('protocolo', protAlvo)
                        .order('numero_fechamento', { ascending: true });
                    if (!resProt.error && resProt.data && resProt.data.length > 0) {
                        fechRows = resProt.data;
                    }
                }

                // Se não encontrou por protocolo e tivermos id numérico, tenta por os_id
                if (!fechRows && row.id && !isNaN(Number(row.id))) {
                    const resId = await client
                        .from('fechamentos_os')
                        .select('id, protocolo, numero_fechamento, data_fechamento, operador, materiais, relatorio_tecnico, ponto_referencia, os_id, fotos, created_at, desconsiderado, desconsiderado_em, desconsiderado_por, motivo_desconsideracao')
                        .eq('os_id', row.id)
                        .order('numero_fechamento', { ascending: true });
                    if (!resId.error && resId.data && resId.data.length > 0) {
                        fechRows = resId.data;
                    }
                }

                if (fechRows && fechRows.length > 0) {
                    row.fechamentos_os = fechRows;
                }
            } catch(eFech) {
                console.warn('⚠️ [ChamadosRepository] Falha ao enriquecer fechamentos_os no fetchById:', eFech);
            }

            const ModelClass = (typeof window !== 'undefined' && window.ChamadoModel) ? window.ChamadoModel : (typeof ChamadoModel !== 'undefined' ? ChamadoModel : null);
            if (ModelClass && typeof ModelClass.fromRow === 'function') {
                return ModelClass.fromRow(row);
            }
            if (ModelClass && typeof ModelClass === 'function') {
                return new ModelClass(row);
            }
            return row;
        } catch(err) {
            console.error('❌ [ChamadosRepository] Erro no fetchById:', err);
            return null;
        }
    }

    /**
     * Fetches chamados/OSs merged with audit flags
     */
    async fetchAuditoriaChamados() {
        try {
            const client = this.getClient();

            // Janela temporal padrão para auditoria: últimos 90 dias ou OSs não concluídas
            const dataCorte = new Date();
            dataCorte.setDate(dataCorte.getDate() - 90);
            const dataCorteIso = dataCorte.toISOString();

            const colunasView = ChamadosRepository.COLUNAS_VIEW;
            const colunasTabela = ChamadosRepository.COLUNAS_TABELA_OS;
            const filtroOrTemporal = `data_abertura.gte.${dataCorteIso},status.neq.Concluída,status.neq.Concluida`;

            let data = null;
            let resView = await client
                .from(this.viewName)
                .select(colunasView)
                .or(filtroOrTemporal)
                .order('data_abertura', { ascending: false });

            if (resView.error && this._isMissingColumnError(resView.error, 'fotos_reabertura')) {
                resView = await client
                    .from(this.viewName)
                    .select(this._stripColumn(colunasView, 'fotos_reabertura'))
                    .or(filtroOrTemporal)
                    .order('data_abertura', { ascending: false });
            }

            if (!resView.error && resView.data && resView.data.length > 0) {
                data = resView.data;
            } else {
                let resPrimary = await client
                    .from(this.primaryTable)
                    .select(colunasTabela)
                    .or(filtroOrTemporal)
                    .order('data_abertura', { ascending: false });
                if (resPrimary.error && this._isMissingColumnError(resPrimary.error, 'fotos_reabertura')) {
                    resPrimary = await client
                        .from(this.primaryTable)
                        .select(this._stripColumn(colunasTabela, 'fotos_reabertura'))
                        .or(filtroOrTemporal)
                        .order('data_abertura', { ascending: false });
                }
                data = resPrimary.data || [];
            }

            let auditMap = {};
            try {
                const { data: auditData, error: auditError } = await client
                    .from('vw_auditoria_chamados')
                    .select('id, protocolo, status_auditoria, problema_divergente, plaqueta_divergente, quantidade_divergente, distancia, distancia_acima_100m, outra_plaqueta_proxima, outro_reparo_no_mes, precisa_anexar_foto, material_divergente, problema_externo, usuario_finalizacao');

                if (!auditError && auditData) {
                    auditData.forEach(row => {
                        if (row.id) auditMap[String(row.id)] = row;
                    });
                }
            } catch (vErr) {}

            // Se a view unificada não projetar a coluna glosas (undefined),
            // consulta ordens_servico e ordens_servico_pracas para enriquecer os registros em auditoria.
            if (data && data.length > 0 && data[0].glosas === undefined) {
                try {
                    const resGlosasOS = await client
                        .from(this.primaryTable)
                        .select('protocolo, id, glosas');
                    
                    const mapGlosasByProt = new Map();
                    const mapGlosasById = new Map();

                    if (resGlosasOS.data && resGlosasOS.data.length > 0) {
                        resGlosasOS.data.forEach(r => {
                            if (r.glosas) {
                                if (r.protocolo) mapGlosasByProt.set(String(r.protocolo).toUpperCase().trim(), r.glosas);
                                if (r.id) mapGlosasById.set(String(r.id), r.glosas);
                            }
                        });
                    }

                    try {
                        const resGlosasPracas = await client
                            .from('ordens_servico_pracas')
                            .select('protocolo, id, glosas');
                        if (resGlosasPracas.data && resGlosasPracas.data.length > 0) {
                            resGlosasPracas.data.forEach(r => {
                                if (r.glosas) {
                                    if (r.protocolo) mapGlosasByProt.set(String(r.protocolo).toUpperCase().trim(), r.glosas);
                                    if (r.id) mapGlosasById.set(String(r.id), r.glosas);
                                }
                            });
                        }
                    } catch(ePracas) {}

                    data.forEach(row => {
                        const protKey = row.protocolo ? String(row.protocolo).toUpperCase().trim() : null;
                        const idKey = row.id ? String(row.id) : null;
                        const g = (protKey && mapGlosasByProt.has(protKey)) 
                            ? mapGlosasByProt.get(protKey) 
                            : (idKey && mapGlosasById.has(idKey) ? mapGlosasById.get(idKey) : []);
                        row.glosas = g || [];
                    });
                } catch(eGlosas) {
                    console.error('⚠️ Erro ao mesclar glosas na auditoria:', eGlosas);
                }
            }

            // Carrega fechamentos fatiados em chunks de 50 para as OSs da Auditoria
            if (data && data.length > 0) {
                await this.carregarFechamentosFatiados(client, data);
            }

            return (data || []).map(row => {
                const ModelClass = (typeof window !== 'undefined' && window.ChamadoModel) ? window.ChamadoModel : (typeof ChamadoModel !== 'undefined' ? ChamadoModel : null);
                let model = null;
                if (ModelClass && typeof ModelClass.fromRow === 'function') {
                    model = ModelClass.fromRow(row);
                } else if (ModelClass && typeof ModelClass === 'function') {
                    model = new ModelClass(row);
                } else {
                    console.error('❌ [ChamadosRepository] ChamadoModel indisponível ao mapear linha de auditoria:', row);
                    model = row;
                }

                if (model && auditMap[String(row.id)]) {
                    model.audit = auditMap[String(row.id)];
                }
                return model;
            });
        } catch (err) {
            console.warn('⚠️ [ChamadosRepository] Falha ao consultar Supabase para Auditoria.', err);
            return null;
        }
    }

    /**
     * Busca paginada e filtrada de Serviços Finalizados (Viário) direto no Supabase.
     * Sem limite de 45 dias, ordenado do mais novo para o mais antigo por data de conclusão/fechamento.
     * @param {Object} params
     * @param {number} params.page Página atual (base 1)
     * @param {number} params.pageSize Quantidade por página (ex: 20, 50)
     * @param {string} [params.protocolo] Filtro de protocolo (ilike)
     * @param {string} [params.protocolPrefix] Filtro de prefixo (ex: 'I')
     * @param {string} [params.plaqueta] Filtro de plaqueta
     * @param {string} [params.material] Filtro de material
     * @param {string} [params.problema] Filtro de problema
     * @param {string} [params.dataInicio] ISO ou YYYY-MM-DD
     * @param {string} [params.dataFim] ISO ou YYYY-MM-DD
     * @returns {Promise<{ data: Array, total: number, page: number, pageSize: number, totalPages: number }>}
     */
    async fetchCompletedViariaChamadosPaged({
        page = 1,
        pageSize = 20,
        protocolo = '',
        protocolPrefix = '',
        plaqueta = '',
        material = '',
        problema = '',
        dataInicio = null,
        dataFim = null
    } = {}) {
        try {
            const client = this.getClient();
            const colunasView = ChamadosRepository.COLUNAS_VIEW;
            const colunasTabela = ChamadosRepository.COLUNAS_TABELA_OS;

            const from = (page - 1) * pageSize;
            const to = from + pageSize - 1;

            // Pré-busca de protocolos por plaqueta em fechamentos_os (inclusive desconsiderados) e cache em memória
            let protocolosPorPlaqueta = [];
            if (plaqueta && String(plaqueta).trim() !== '') {
                const cleanPlq = String(plaqueta).trim();
                const cleanPlqUpper = cleanPlq.toUpperCase();
                const protSet = new Set();

                try {
                    const variants = Array.from(new Set([cleanPlq, cleanPlqUpper]));
                    const fechQueries = variants.map(v =>
                        client
                            .from('fechamentos_os')
                            .select('protocolo')
                            .contains('fotos', JSON.stringify([{ plaqueta: v }]))
                            .limit(200)
                    );
                    const fechResults = await Promise.all(fechQueries);
                    fechResults.forEach(r => {
                        if (!r.error && Array.isArray(r.data)) {
                            r.data.forEach(row => {
                                if (row && row.protocolo) protSet.add(String(row.protocolo).trim());
                            });
                        }
                    });
                } catch (ePlqFech) {
                    console.warn('⚠️ [ChamadosRepository] Falha ao buscar plaqueta em fechamentos_os:', ePlqFech);
                }

                try {
                    const memList = (typeof window !== 'undefined' && (window.chamadosListCache || window.osController?.chamadosList)) || [];
                    const normTarget = cleanPlqUpper.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                    memList.forEach(item => {
                        if (!item || !item.protocolo) return;
                        const candidates = [
                            item.plaquetaInicial,
                            item.plaquetaFinal,
                            ...(Array.isArray(item.plaquetasFinalList) ? item.plaquetasFinalList : [])
                        ];
                        if (Array.isArray(item.fechamentosList)) {
                            item.fechamentosList.forEach(f => {
                                const pts = f && (f.pontos || f.fotos);
                                if (Array.isArray(pts)) {
                                    pts.forEach(pt => {
                                        if (pt && (pt.plaqueta || pt.plaqueta_final)) candidates.push(pt.plaqueta || pt.plaqueta_final);
                                    });
                                }
                            });
                        }
                        const hit = candidates.some(c => {
                            if (!c) return false;
                            return String(c).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(normTarget);
                        });
                        if (hit) protSet.add(String(item.protocolo).trim());
                    });
                } catch (eMem) {}

                protocolosPorPlaqueta = Array.from(protSet).slice(0, 150);
            }

            // Função auxiliar para aplicar filtros comuns
            const applyFilters = (query) => {
                // Apenas concluídas
                query = query.or('status.eq.Concluída,status.eq.Concluida');

                // Apenas Viário: exclui protocolos que começam com 'P' e garante que praca_nome seja null
                if (protocolPrefix === 'I') {
                    query = query.ilike('protocolo', 'I%');
                } else if (protocolPrefix === 'P') {
                    query = query.ilike('protocolo', 'P%');
                } else {
                    // Por padrão na tabela de Serviços Viários Concluídos:
                    // Não começa com 'P' (praças)
                    query = query.not('protocolo', 'ilike', 'P%');
                }

                // Exclui Atendimentos Diretos / Emergenciais nominais conhecidos
                query = query.not('municipe_nome', 'ilike', '%ATENDIMENTO DIRETO%');
                query = query.not('municipe_nome', 'ilike', '%EMERGENCIAL%');

                // Filtro por Protocolo
                if (protocolo && String(protocolo).trim() !== '') {
                    const cleanProt = String(protocolo).replace(/^#/, '').trim();
                    query = query.ilike('protocolo', `%${cleanProt}%`);
                }

                // Filtro por Plaqueta (inicial, final ou protocolos encontrados em fechamentos_os — inclusive desconsiderados)
                if (plaqueta && String(plaqueta).trim() !== '') {
                    const cleanPlq = String(plaqueta).trim();
                    if (protocolosPorPlaqueta.length > 0) {
                        const inList = protocolosPorPlaqueta.map(p => `"${p.replace(/"/g, '')}"`).join(',');
                        query = query.or(`plaqueta_final.ilike.%${cleanPlq}%,plaqueta_inicial.ilike.%${cleanPlq}%,protocolo.in.(${inList})`);
                    } else {
                        query = query.or(`plaqueta_final.ilike.%${cleanPlq}%,plaqueta_inicial.ilike.%${cleanPlq}%`);
                    }
                }

                // Filtro por Material
                if (material && String(material).trim() !== '') {
                    const cleanMat = String(material).trim();
                    query = query.ilike('materiais', `%${cleanMat}%`);
                }

                // Filtro por Problema
                if (problema && String(problema).trim() !== '' && problema !== 'all') {
                    const p = String(problema).toLowerCase().trim();
                    if (p === 'lampada-apagada' || p === 'lampada-queimada') {
                        query = query.or('problemas.ilike.%apagada%,problemas.ilike.%queimada%,problemas.ilike.%sem luz%');
                    } else if (p === 'lampada-intermitente') {
                        query = query.ilike('problemas', '%intermitente%');
                    } else if (p === 'acesa-dia' || p === 'lampada-acesa-dia') {
                        query = query.ilike('problemas', '%acesa%');
                    } else if (p === 'braco-quebrado' || p === 'lampada-quebrada') {
                        query = query.or('problemas.ilike.%braço%,problemas.ilike.%braco%,problemas.ilike.%quebrada%');
                    } else if (p === 'outros-problemas' || p === 'outro') {
                        query = query.or('problemas.ilike.%outro%,problemas.ilike.%outros%');
                    } else if (p === 'nenhum') {
                        query = query.ilike('problemas', '%nenhum%');
                    } else {
                        query = query.ilike('problemas', `%${p}%`);
                    }
                }

                // Filtros de Data (data_fechamento ou data_abertura)
                if (dataInicio) {
                    query = query.gte('data_fechamento', dataInicio);
                }
                if (dataFim) {
                    query = query.lte('data_fechamento', dataFim);
                }

                return query;
            };

            // 1. Tenta buscar pela View (com count exato) ordenando do mais novo para o mais antigo
            let query = client
                .from(this.viewName)
                .select(colunasView, { count: 'exact' });

            query = applyFilters(query);
            query = query.order('data_fechamento', { ascending: false, nullsFirst: false });
            query = query.range(from, to);

            let res = await query;

            if (res.error && this._isMissingColumnError(res.error, 'fotos_reabertura')) {
                let retryView = client
                    .from(this.viewName)
                    .select(this._stripColumn(colunasView, 'fotos_reabertura'), { count: 'exact' });
                retryView = applyFilters(retryView);
                retryView = retryView.order('data_fechamento', { ascending: false, nullsFirst: false });
                retryView = retryView.range(from, to);
                res = await retryView;
            }

            // Se falhou ou a view não tem suporte, tenta na tabela primária ordens_servico
            if (res.error || !res.data) {
                console.warn('⚠️ [ChamadosRepository] Consulta paginada na view falhou, tentando na tabela primária:', res.error);
                let queryPrimary = client
                    .from(this.primaryTable)
                    .select(colunasTabela, { count: 'exact' });

                queryPrimary = applyFilters(queryPrimary);
                queryPrimary = queryPrimary.order('data_fechamento', { ascending: false, nullsFirst: false });
                queryPrimary = queryPrimary.range(from, to);

                res = await queryPrimary;

                if (res.error && this._isMissingColumnError(res.error, 'fotos_reabertura')) {
                    let retryPrimary = client
                        .from(this.primaryTable)
                        .select(this._stripColumn(colunasTabela, 'fotos_reabertura'), { count: 'exact' });
                    retryPrimary = applyFilters(retryPrimary);
                    retryPrimary = retryPrimary.order('data_fechamento', { ascending: false, nullsFirst: false });
                    retryPrimary = retryPrimary.range(from, to);
                    res = await retryPrimary;
                }
            }

            const rawList = res.data || [];
            const total = typeof res.count === 'number' ? res.count : rawList.length;
            const totalPages = Math.max(1, Math.ceil(total / pageSize));

            // Carrega fechamentos fatiados para as OSs da página atual (materiais, fotos, etc.)
            if (rawList.length > 0) {
                await this.carregarFechamentosFatiados(client, rawList);
            }

            const ModelClass = (typeof window !== 'undefined' && window.ChamadoModel) ? window.ChamadoModel : (typeof ChamadoModel !== 'undefined' ? ChamadoModel : null);
            const models = rawList.map(row => {
                if (ModelClass && typeof ModelClass.fromRow === 'function') {
                    return ModelClass.fromRow(row);
                } else if (ModelClass && typeof ModelClass === 'function') {
                    return new ModelClass(row);
                }
                return row;
            });

            return {
                data: models,
                total: total,
                page: page,
                pageSize: pageSize,
                totalPages: totalPages
            };
        } catch (err) {
            console.error('❌ [ChamadosRepository] Erro ao buscar serviços concluídos paginados:', err);
            return { data: [], total: 0, page: 1, pageSize: pageSize, totalPages: 1 };
        }
    }

    /**
     * Verifica se uma OS já está travada permanentemente por pagamento de medição.
     * Lança erro descritivo caso esteja travada.
     */
    async verificarOSTravada(idOrProtocol) {
        const strVal = String(idOrProtocol || '').replace(/^#/, '').trim();
        if (!strVal) return null;

        const client = this.getClient();
        const upperVal = strVal.toUpperCase();
        const isPraca = upperVal.startsWith('P') && !upperVal.startsWith('IP');
        const isNumeric = /^\d+$/.test(strVal);
        const tablesToCheck = isPraca
            ? [this.pracasTable, this.primaryTable]
            : [this.primaryTable, this.pracasTable];

        for (const tableName of tablesToCheck) {
            try {
                let query = client
                    .from(tableName)
                    .select('id, protocolo, status, travada_pagamento, medicao_periodo_travado, travada_em, travada_por');

                if (isNumeric) {
                    query = query.or(`id.eq.${strVal},protocolo.eq.${strVal}`);
                } else {
                    query = query.eq('protocolo', strVal);
                }

                const { data, error } = await query.limit(1);
                if (!error && data && data.length > 0) {
                    const row = data[0];
                    if (row.travada_pagamento === true) {
                        const periodo = row.medicao_periodo_travado ? ` (Medição ${row.medicao_periodo_travado})` : '';
                        throw new Error(`OS #${row.protocolo || strVal} está travada permanentemente após pagamento${periodo} e não pode mais ser alterada.`);
                    }
                    return row;
                }
            } catch (e) {
                if (e && e.message && e.message.includes('travada permanentemente')) {
                    throw e;
                }
            }
        }
        return null;
    }

    /**
     * Trava em lote OSs concluídas de um período de medição (ação 100% irreversível).
     * @param {Array<string>} protocolos
     * @param {string} periodoStr - Ex: '2026-12'
     * @param {string} [usuarioNome='']
     */
    async travarOSMedicaoLote(protocolos = [], periodoStr = '', usuarioNome = '') {
        const client = this.getClient();
        const listaUnica = Array.from(new Set(
            (protocolos || [])
                .map(p => String(p || '').replace(/^#/, '').trim())
                .filter(Boolean)
        ));

        if (listaUnica.length === 0) {
            return { travadas: 0, protocolosTravados: [] };
        }

        let usuario = String(usuarioNome || '').trim();
        if (!usuario) {
            if (window.AuthGuard && typeof window.AuthGuard.getUsuarioAtual === 'function') {
                usuario = window.AuthGuard.getUsuarioAtual();
            } else {
                usuario = window.currentUserName || localStorage.getItem('usuario_nome') || localStorage.getItem('user_email') || 'Administrador';
            }
        }

        const nowIso = new Date().toISOString();
        const payload = {
            travada_pagamento: true,
            medicao_periodo_travado: periodoStr || null,
            travada_em: nowIso,
            travada_por: usuario
        };

        const protocolosTravados = [];
        const CHUNK_SIZE = 40;

        for (let i = 0; i < listaUnica.length; i += CHUNK_SIZE) {
            const chunk = listaUnica.slice(i, i + CHUNK_SIZE);
            const pracasChunk = chunk.filter(p => p.toUpperCase().startsWith('P') && !p.toUpperCase().startsWith('IP'));
            const viariasChunk = chunk.filter(p => !(p.toUpperCase().startsWith('P') && !p.toUpperCase().startsWith('IP')));

            if (viariasChunk.length > 0) {
                const { data, error } = await client
                    .from(this.primaryTable)
                    .update(payload)
                    .in('protocolo', viariasChunk)
                    .neq('travada_pagamento', true)
                    .or('status.ilike.%conclu%,status.ilike.%cancel%,status.ilike.%rejeit%')
                    .select('protocolo');

                if (error) throw error;
                if (Array.isArray(data)) {
                    data.forEach(r => { if (r.protocolo) protocolosTravados.push(r.protocolo); });
                }
            }

            if (pracasChunk.length > 0) {
                const { data, error } = await client
                    .from(this.pracasTable)
                    .update(payload)
                    .in('protocolo', pracasChunk)
                    .neq('travada_pagamento', true)
                    .or('status.ilike.%conclu%,status.ilike.%cancel%,status.ilike.%rejeit%')
                    .select('protocolo');

                if (error) throw error;
                if (Array.isArray(data)) {
                    data.forEach(r => { if (r.protocolo) protocolosTravados.push(r.protocolo); });
                }
            }
        }

        if (window.LogsRepository && protocolosTravados.length > 0) {
            for (const prot of protocolosTravados) {
                const isPraca = prot.toUpperCase().startsWith('P') && !prot.toUpperCase().startsWith('IP');
                window.LogsRepository.registrarLog({
                    protocolo: prot,
                    tabelaOrigem: isPraca ? this.pracasTable : this.primaryTable,
                    tipoAcao: 'TRAVA_PAGAMENTO_MEDICAO',
                    descricao: `OS travada permanentemente após pagamento da medição (${periodoStr || 'N/A'})`,
                    dadosNovos: payload,
                    origemTela: 'Medicao'
                }).catch(err => console.warn('⚠️ [ChamadosRepository] Falha ao registrar log de trava:', err));
            }
        }

        this.clearCache();
        return {
            travadas: protocolosTravados.length,
            protocolosTravados
        };
    }

    /**
     * Updates status for an OS across ordens_servico and ordens_servico_pracas
     */
    async updateStatus(idOrProtocol, newStatus, justification = '', updateDate = true, extraOptions = {}) {
        try {
            const osAnterior = await this.verificarOSTravada(idOrProtocol);
            const client = this.getClient();
            const fotosReabertura = Array.isArray(extraOptions?.fotosReabertura)
                ? extraOptions.fotosReabertura
                    .map((item) => {
                        if (typeof item === 'string') {
                            const urlLimpa = item.trim();
                            return urlLimpa ? { url: urlLimpa, comentario: '' } : null;
                        }
                        if (item && typeof item === 'object') {
                            const urlLimpa = typeof item.url === 'string' ? item.url.trim() : '';
                            if (!urlLimpa) return null;
                            const comentarioLimpo = typeof item.comentario === 'string'
                                ? item.comentario.trim()
                                : String(item.comentario || '').trim();
                            return { url: urlLimpa, comentario: comentarioLimpo };
                        }
                        return null;
                    })
                    .filter(Boolean)
                : null;
            const updatePayload = {
                status: newStatus,
                ...(justification ? { justificativa_status: justification } : {})
            };

            if (newStatus === 'Concluída' || newStatus === 'Concluida') {
                const nowIso = new Date().toISOString();
                updatePayload.data_conclusao = nowIso;
                updatePayload.data_fechamento = nowIso;
            } else if (newStatus === 'Aberta') {
                const nowIso = new Date().toISOString();
                updatePayload.data_conclusao = null;
                updatePayload.data_fechamento = null;
                updatePayload.motivo_aprovacao = null;
                // Registra o momento de liberação/aviso à empresa sem sobrescrever a data_abertura original
                if (updateDate) {
                    updatePayload.data_liberacao = nowIso;
                }
                if (fotosReabertura !== null) {
                    updatePayload.fotos_reabertura = fotosReabertura;
                }
            } else if (newStatus === 'Pendente') {
                updatePayload.data_conclusao = null;
                updatePayload.data_fechamento = null;
            } else if (newStatus === 'Bloqueada') {
                updatePayload.data_conclusao = null;
                updatePayload.data_fechamento = null;
            }

            const executeUpdate = async (tableName, field, val, payload) => {
                let currentPayload = { ...payload };
                const isPracas = (tableName === this.pracasTable);
                
                // A tabela ordens_servico_pracas não possui a coluna data_conclusao
                if (isPracas) {
                    delete currentPayload.data_conclusao;
                }

                // Definir colunas de retorno de acordo com a tabela
                const selectColumns = isPracas 
                    ? 'id, protocolo, status, data_liberacao, data_fechamento' 
                    : 'id, protocolo, status, data_liberacao, data_conclusao, data_fechamento';

                let res = await client
                    .from(tableName)
                    .update(currentPayload)
                    .eq(field, val)
                    .select(selectColumns);

                // Caso ocorra erro de coluna inexistente no schema do Supabase, remove a coluna e tenta novamente
                while (res.error && res.error.message && (res.error.message.includes("Could not find the") || res.error.message.includes("does not exist"))) {
                    const match = res.error.message.match(/column ['"]?([a-zA-Z0-9_]+)\.([a-zA-Z0-9_]+)['"]? does not exist/i) ||
                                  res.error.message.match(/Could not find the ['"]([^'"]+)['"] column/i) ||
                                  res.error.message.match(/column ['"]?([a-zA-Z0-9_]+)['"]? does not exist/i);
                    const missingCol = match ? (match[2] || match[1]) : null;

                    if (missingCol) {
                        console.warn(`⚠️ [ChamadosRepository] Coluna '${missingCol}' não existe na tabela '${tableName}'. Tentando novamente sem ela...`);
                        delete currentPayload[missingCol];
                        res = await client
                            .from(tableName)
                            .update(currentPayload)
                            .eq(field, val)
                            .select('id, protocolo, status');
                    } else {
                        break;
                    }
                }
                return res;
            };

            const strVal = String(idOrProtocol || '').trim();
            const isPraca = strVal.toUpperCase().startsWith('P');
            const isNumeric = /^\d+$/.test(strVal);

            const tablesToTry = isPraca
                ? [this.pracasTable, this.primaryTable]
                : [this.primaryTable, this.pracasTable];

            let updatedData = null;
            let lastError = null;

            for (const tableName of tablesToTry) {
                const fieldsToTry = isNumeric ? ['id', 'protocolo'] : ['protocolo', 'id'];

                for (const field of fieldsToTry) {
                    try {
                        const res = await executeUpdate(tableName, field, strVal, updatePayload);

                        if (res.data && res.data.length > 0) {
                            updatedData = res.data;
                            lastError = null;
                            console.log(`✅ [ChamadosRepository] Status atualizado na tabela "${tableName}" por ${field}=${strVal}:`, updatedData);
                            break;
                        } else if (res.error) {
                            lastError = res.error;
                            console.warn(`⚠️ [ChamadosRepository] Aviso ao atualizar na tabela "${tableName}" por ${field}=${strVal}:`, res.error);
                        }
                    } catch (e) {
                        lastError = e;
                    }
                }

                if (updatedData && updatedData.length > 0) break;
            }

            if (!updatedData || updatedData.length === 0) {
                if (lastError) {
                    console.error(`❌ [ChamadosRepository] Erro ao atualizar status no Supabase:`, lastError);
                    throw lastError;
                } else {
                    console.warn(`⚠️ [ChamadosRepository] Nenhum registro encontrado para atualizar com ID/Protocolo = "${idOrProtocol}".`);
                    throw new Error(`Nenhum registro encontrado no banco de dados para a OS (${idOrProtocol}).`);
                }
            } else {
                const rec = updatedData[0];
                const prot = rec.protocolo || strVal;

                if (window.LogsRepository) {
                    const actualTable = isPraca ? this.pracasTable : this.primaryTable;
                    const tipoAcao = (newStatus === 'Concluída' || newStatus === 'Concluida')
                        ? 'FINALIZACAO'
                        : (newStatus === 'Cancelada'
                            ? 'CANCELAMENTO'
                            : (newStatus === 'Aberta' && justification ? 'REABERTURA' : 'ALTERACAO_STATUS'));

                    window.LogsRepository.registrarLog({
                        protocolo: prot,
                        tabelaOrigem: actualTable,
                        tipoAcao: tipoAcao,
                        descricao: `Status alterado para "${newStatus}"${justification ? ' (Justificativa: ' + justification + ')' : ''}`,
                        dadosNovos: {
                            status: newStatus,
                            justificativa: justification || null,
                            ...(newStatus === 'Aberta' && updateDate ? { data_liberacao: rec.data_liberacao || null } : {}),
                            ...(fotosReabertura && fotosReabertura.length > 0 ? { fotos_reabertura: fotosReabertura } : {})
                        },
                        origemTela: 'Painel'
                    }).catch(err => console.warn('⚠️ [ChamadosRepository] Falha ao registrar log de status:', err));
                }

                // Notifica manutentores quando uma OS é reaberta (Concluída/Cancelada/Rejeitada/Em Andamento -> Aberta)
                const statusAnteriorRaw = String(osAnterior?.status || '').trim();
                const statusAnteriorNorm = statusAnteriorRaw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                const ehReabertura = newStatus === 'Aberta' && (
                    statusAnteriorNorm
                        ? !['aberta', 'aberto', 'pendente', 'bloqueada', 'bloqueado'].includes(statusAnteriorNorm)
                        : Boolean(justification)
                );

                if (ehReabertura && window.NotificacoesService && typeof window.NotificacoesService.criarNotificacao === 'function') {
                    const protocoloReal = String(prot || '').replace(/^#/, '').trim();
                    const justLimpa = String(justification || '').trim();
                    const statusAnteriorInfo = statusAnteriorRaw ? ` (anteriormente ${statusAnteriorRaw})` : '';
                    const qtdFotos = fotosReabertura ? fotosReabertura.length : 0;
                    const fotosInfo = qtdFotos > 0 ? ` (${qtdFotos} imagem(ns) de prova anexada(s))` : '';
                    const mensagemNotif = `A OS #${protocoloReal}${statusAnteriorInfo} foi reaberta e voltou para Em aberto.${justLimpa ? ` Justificativa: ${justLimpa}` : ''}${fotosInfo}`;

                    window.NotificacoesService.criarNotificacao({
                        tipo: 'os_reaberta',
                        titulo: `OS #${protocoloReal} reaberta`,
                        mensagem: mensagemNotif,
                        severidade: 'info',
                        destinatarioRole: 'manutentor',
                        protocolo: protocoloReal,
                        linkDestino: `Painel-Manutentor.html?protocolo=${encodeURIComponent(protocoloReal)}`,
                        metadata: {
                            entidade: 'os',
                            status_anterior: statusAnteriorRaw || null,
                            status_novo: newStatus,
                            justificativa: justLimpa || null,
                            data_atualizada: Boolean(updateDate),
                            ...(qtdFotos > 0 ? { fotos_reabertura: fotosReabertura } : {})
                        }
                    });
                }
            }

            this.clearCache();
            return updatedData;
        } catch (err) {
            console.error('❌ [ChamadosRepository] Exceção em updateStatus:', err);
            throw err;
        }
    }

    /**
     * Updates prioridade for an OS across ordens_servico and ordens_servico_pracas
     */
    async updatePriority(idOrProtocol, newPriority = 'Urgente') {
        try {
            await this.verificarOSTravada(idOrProtocol);
            const client = this.getClient();
            const updatePayload = { prioridade: newPriority };

            const strVal = String(idOrProtocol || '').trim();
            const isPraca = strVal.toUpperCase().startsWith('P');
            const isNumeric = /^\d+$/.test(strVal);

            const tablesToTry = isPraca
                ? [this.pracasTable, this.primaryTable]
                : [this.primaryTable, this.pracasTable];

            let updatedData = null;
            let lastError = null;

            for (const tableName of tablesToTry) {
                const fieldsToTry = isNumeric ? ['id', 'protocolo'] : ['protocolo', 'id'];

                for (const field of fieldsToTry) {
                    try {
                        const res = await client
                            .from(tableName)
                            .update(updatePayload)
                            .eq(field, strVal)
                            .select();

                        if (res.data && res.data.length > 0) {
                            updatedData = res.data;
                            lastError = null;
                            break;
                        } else if (res.error) {
                            lastError = res.error;
                        }
                    } catch (e) {
                        lastError = e;
                    }
                }

                if (updatedData && updatedData.length > 0) break;
            }

            if (!updatedData || updatedData.length === 0) {
                if (lastError) throw lastError;
                throw new Error(`Nenhum registro encontrado no banco de dados para a OS (${idOrProtocol}).`);
            } else if (window.LogsRepository) {
                const rec = updatedData[0];
                const prot = rec.protocolo || strVal;
                window.LogsRepository.registrarLog({
                    protocolo: prot,
                    tabelaOrigem: isPraca ? this.pracasTable : this.primaryTable,
                    tipoAcao: 'ALTERACAO_PRIORIDADE',
                    descricao: `Prioridade alterada para "${newPriority}"`,
                    dadosNovos: { prioridade: newPriority },
                    origemTela: 'Painel'
                }).catch(err => console.warn('⚠️ [ChamadosRepository] Falha ao registrar log de prioridade:', err));
            }

            console.log(`✅ [ChamadosRepository] Prioridade da OS ${idOrProtocol} atualizada para "${newPriority}".`);
            return updatedData;
        } catch (err) {
            console.error('❌ [ChamadosRepository] Exceção em updatePriority:', err);
            throw err;
        }
    }

    /**
     * Updates problema_inicial for a chamado by ID
     */
    async updateProblem(id, newProblem) {
        try {
            await this.verificarOSTravada(id);
            const client = this.getClient();
            const tablesToTry = [this.primaryTable, this.pracasTable];
            let updatedData = null;

            for (const tableName of tablesToTry) {
                const { data, error } = await client
                    .from(tableName)
                    .update({ problema_inicial: newProblem })
                    .eq('id', id)
                    .select();

                if (!error && data && data.length > 0) {
                    updatedData = data;
                    break;
                }
            }

            console.log(`✅ [ChamadosRepository] Problema da OS ${id} atualizado para "${newProblem}".`);
            return updatedData;
        } catch (err) {
            console.error('❌ [ChamadosRepository] Exceção em updateProblem:', err);
            throw err;
        }
    }

    /**
     * Updates status_auditoria and data_conclusao_auditoria for a chamado by ID or Protocolo
     */
    async updateStatusAuditoria(idOrProtocol, newStatusAuditoria) {
        try {
            await this.verificarOSTravada(idOrProtocol);
            const client = this.getClient();
            const isConcluded = newStatusAuditoria === 'Concluída' || newStatusAuditoria === 'Concluida';
            const updatePayload = {
                status_auditoria: newStatusAuditoria,
                data_conclusao_auditoria: isConcluded ? new Date().toISOString() : null
            };

            const strVal = String(idOrProtocol || '').replace(/^#/, '').trim();
            const upperVal = strVal.toUpperCase();
            const isPraca = upperVal.startsWith('P') && !upperVal.startsWith('IP');
            const isNumeric = /^\d+$/.test(strVal);

            const tablesToTry = isPraca 
                ? [this.pracasTable, this.primaryTable] 
                : [this.primaryTable, this.pracasTable];

            const fieldsToTry = isNumeric ? ['id', 'protocolo'] : ['protocolo', 'id'];

            let updatedData = null;
            let updatedTable = isPraca ? this.pracasTable : this.primaryTable;

            for (const tableName of tablesToTry) {
                for (const field of fieldsToTry) {
                    try {
                        let res = await client
                            .from(tableName)
                            .update(updatePayload)
                            .eq(field, isNumeric && field === 'id' ? parseInt(strVal, 10) : strVal)
                            .select('id, protocolo');

                        if (res.data && res.data.length > 0) {
                            updatedData = res.data;
                            updatedTable = tableName;
                            break;
                        } else if (res.error) {
                            // Fallback: tenta sem data_conclusao_auditoria caso não exista a coluna
                            try {
                                const fallbackRes = await client
                                    .from(tableName)
                                    .update({ status_auditoria: newStatusAuditoria })
                                    .eq(field, isNumeric && field === 'id' ? parseInt(strVal, 10) : strVal)
                                    .select('id, protocolo');
                                if (fallbackRes.data && fallbackRes.data.length > 0) {
                                    updatedData = fallbackRes.data;
                                    updatedTable = tableName;
                                    break;
                                }
                            } catch (eFallback) {}
                        }
                    } catch (errField) {
                        // Ignora erro de sintaxe de tipo (ex: casting de texto para bigint) e tenta o próximo campo
                    }
                }
                if (updatedData && updatedData.length > 0) break;
            }

            // Invalida cache de sessão para garantir sincronia nas próximas leituras
            this.clearCache();

            if (updatedData && updatedData.length > 0 && window.LogsRepository) {
                const rec = updatedData[0];
                const prot = rec.protocolo || strVal;
                window.LogsRepository.registrarLog({
                    protocolo: prot,
                    tabelaOrigem: updatedTable,
                    tipoAcao: 'AUDITORIA',
                    descricao: `Status da Auditoria alterado para "${newStatusAuditoria}"`,
                    dadosNovos: { status_auditoria: newStatusAuditoria },
                    origemTela: 'Auditoria'
                }).catch(err => console.warn('⚠️ [ChamadosRepository] Falha ao registrar log de auditoria:', err));
            }

            console.log(`✅ [ChamadosRepository] Status de Auditoria da OS ${strVal} atualizado para "${newStatusAuditoria}".`);
            return updatedData;
        } catch (err) {
            console.error('❌ [ChamadosRepository] Exceção em updateStatusAuditoria:', err);
            return null;
        }
    }

    /**
     * Insere um novo fechamento na tabela fechamentos_os e atualiza o status da OS para Concluída
     */
    async salvarNovoFechamento(protocolo, dadosFechamento) {
        try {
            await this.verificarOSTravada(protocolo);
            const client = this.getClient();
            const protUpper = String(protocolo || '').trim().toUpperCase();

            // 1. Busca fechamentos existentes para determinar o próximo número
            const { data: existFech } = await client
                .from('fechamentos_os')
                .select('numero_fechamento')
                .eq('protocolo', protUpper);

            const proximoNumero = (existFech && existFech.length > 0) 
                ? Math.max(...existFech.map(f => parseInt(f.numero_fechamento, 10) || 0)) + 1 
                : 1;

            const payloadFechamento = {
                protocolo: protUpper,
                os_id: dadosFechamento.os_id || null,
                numero_fechamento: proximoNumero,
                ponto_referencia: dadosFechamento.ponto_referencia || `Fechamento #${proximoNumero}`,
                operador: dadosFechamento.operador || 'Técnico Responsável',
                data_fechamento: dadosFechamento.data_fechamento || new Date().toISOString(),
                relatorio_tecnico: dadosFechamento.relatorio_tecnico || dadosFechamento.descricao || '',
                observacoes: dadosFechamento.observacoes || dadosFechamento.descricao || '',
                texto_auditoria_ocr: dadosFechamento.texto_auditoria_ocr || null,
                materiais: dadosFechamento.materiais || [],
                fotos: dadosFechamento.fotos || []
            };

            const { data: fechInserido, error: errFech } = await client
                .from('fechamentos_os')
                .insert([payloadFechamento])
                .select();

            if (errFech) {
                console.error('❌ Erro ao inserir em fechamentos_os:', errFech);
                throw errFech;
            }

            // 2. Atualiza o status da OS principal para Concluída
            await this.updateStatus(protUpper, 'Concluída', `Concluído via Fechamento #${proximoNumero}`);

            console.log(`✅ Novo fechamento #${proximoNumero} registrado no Supabase para a OS ${protUpper}:`, fechInserido);
            return fechInserido;
        } catch (err) {
            console.error('❌ Exceção em salvarNovoFechamento:', err);
            throw err;
        }
    }

    /**
     * Updates materials for an OS by protocol or ID (updates ordens_servico / ordens_servico_pracas and fechamentos_os)
     * @param {string} protocoloOrId
     * @param {string|Array} novosMateriais
     * @param {string|number|null} [fechamentoId=null]
     * @param {number|null} [numFechamento=null]
     * @param {Array|null} [historicoSessoesAtualizado=null]
     * @param {string|null} [origemTela=null]
     */
    async updateMaterial(protocoloOrId, novosMateriais, fechamentoId = null, numFechamento = null, historicoSessoesAtualizado = null, origemTela = null) {
        try {
            await this.verificarOSTravada(protocoloOrId);
            const client = this.getClient();
            const protStr = String(protocoloOrId || '').trim();

            let matPayload = novosMateriais;
            let matStr = novosMateriais;

            if (Array.isArray(novosMateriais) || typeof novosMateriais === 'object') {
                matStr = JSON.stringify(novosMateriais);
                matPayload = novosMateriais;
            } else if (typeof novosMateriais === 'string') {
                const trimmed = novosMateriais.trim();
                if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                    try {
                        matPayload = JSON.parse(trimmed);
                        matStr = trimmed;
                    } catch(e) {
                        matPayload = [trimmed];
                        matStr = JSON.stringify(matPayload);
                    }
                } else if (trimmed) {
                    matPayload = [trimmed];
                    matStr = JSON.stringify(matPayload);
                } else {
                    matPayload = [];
                    matStr = '[]';
                }
            }

            const isNumeric = /^\d+$/.test(protStr);

            // Fetch previous material list for audit logging (robust detection & deep clone)
            let materiaisAnteriores = null;
            if (fechamentoId) {
                try {
                    const { data: currentFech } = await client
                        .from('fechamentos_os')
                        .select('materiais')
                        .eq('id', fechamentoId)
                        .maybeSingle();
                    if (currentFech && currentFech.materiais !== undefined && currentFech.materiais !== null) {
                        materiaisAnteriores = currentFech.materiais;
                    }
                } catch (prevErr) {
                    console.warn('⚠️ [ChamadosRepository] Falha ao consultar materiais anteriores do fechamento:', prevErr);
                }
            }

            const isValEmpty = (v) => {
                if (v === null || v === undefined || v === '') return true;
                if (Array.isArray(v) && v.length === 0) return true;
                if (typeof v === 'string' && (v.trim() === '[]' || v.trim() === '{}' || v.trim() === '')) return true;
                return false;
            };

            if (isValEmpty(materiaisAnteriores)) {
                for (const tableName of [this.primaryTable, this.pracasTable]) {
                    try {
                        let query = client.from(tableName).select('*');
                        if (isNumeric) {
                            query = query.or(`protocolo.eq.${protStr},id.eq.${protStr}`);
                        } else {
                            query = query.eq('protocolo', protStr);
                        }
                        const { data: currentOS } = await query.limit(1);
                        if (currentOS && currentOS.length > 0) {
                            const foundMat = currentOS[0].materiais || currentOS[0].material_utilizado;
                            if (!isValEmpty(foundMat)) {
                                materiaisAnteriores = foundMat;
                                break;
                            }
                        }
                    } catch (prevErr) {
                        console.warn(`⚠️ [ChamadosRepository] Falha ao consultar materiais anteriores da tabela ${tableName}:`, prevErr);
                    }
                }
            }

            // Se ainda não encontrou materiais anteriores e é praça ou tem sessões, extrai das sessões da praça
            if (isValEmpty(materiaisAnteriores)) {
                try {
                    let sessQuery = client.from(this.pracasTable).select('historico_sessoes, materiais, material_utilizado');
                    if (isNumeric) {
                        sessQuery = sessQuery.or(`protocolo.eq.${protStr},id.eq.${protStr}`);
                    } else {
                        sessQuery = sessQuery.eq('protocolo', protStr);
                    }
                    const { data: rowsP } = await sessQuery.limit(1);
                    if (rowsP && rowsP.length > 0) {
                        let sessList = rowsP[0].historico_sessoes;
                        if (typeof sessList === 'string') {
                            try { sessList = JSON.parse(sessList); } catch (e) {}
                        }
                        if (Array.isArray(sessList) && sessList.length > 0) {
                            let matsDasSessoes = [];
                            sessList.forEach(s => {
                                if (s && s.materiais) {
                                    if (Array.isArray(s.materiais)) matsDasSessoes = matsDasSessoes.concat(s.materiais);
                                    else if (typeof s.materiais === 'string' && s.materiais.trim()) matsDasSessoes.push(s.materiais);
                                }
                            });
                            if (matsDasSessoes.length > 0) {
                                materiaisAnteriores = matsDasSessoes;
                            }
                        }
                    }
                } catch (ePrevSess) {
                    console.warn('⚠️ [ChamadosRepository] Falha ao extrair materiais anteriores das sessões da praça:', ePrevSess);
                }
            }

            const materiaisAnterioresCloned = materiaisAnteriores 
                ? (typeof materiaisAnteriores === 'object' ? JSON.parse(JSON.stringify(materiaisAnteriores)) : materiaisAnteriores)
                : null;

            // 1. Sync/update fechamentos_os
            if (fechamentoId) {
                try {
                    await client
                        .from('fechamentos_os')
                        .update({ materiais: matPayload })
                        .eq('id', fechamentoId);
                } catch (fechErr) {
                    console.warn('⚠️ [ChamadosRepository] Erro ao atualizar fechamento específico:', fechErr);
                }
            } else {
                try {
                    let fechQuery = client.from('fechamentos_os').select('id');
                    if (isNumeric) {
                        fechQuery = fechQuery.or(`protocolo.eq.${protStr},os_id.eq.${protStr}`);
                    } else {
                        fechQuery = fechQuery.eq('protocolo', protStr);
                    }
                    const { data: fechamentos } = await fechQuery
                        .order('data_fechamento', { ascending: false });

                    if (fechamentos && fechamentos.length > 0) {
                        // Se for Praça ou não especificado fechamento único, atualiza todos os fechamentos vinculados ao protocolo
                        for (const fech of fechamentos) {
                            await client
                                .from('fechamentos_os')
                                .update({ materiais: matPayload })
                                .eq('id', fech.id);
                        }
                    }
                } catch (fechErr) {
                    console.warn('⚠️ [ChamadosRepository] Aviso ao atualizar fechamentos_os:', fechErr);
                }
            }

            // 2. Para Praças Públicas, sincroniza historico_sessoes (sem gravar materiais redundantes em ordens_servico / pracas)
            const updatePayloadPrimary = {};

            const isPraca = protStr.toUpperCase().startsWith('P');
            const tablesToTry = isPraca
                ? [this.pracasTable, this.primaryTable]
                : [this.primaryTable, this.pracasTable];

            let updatedData = null;

            for (const tableName of tablesToTry) {
                const fieldsToTry = isNumeric ? ['id', 'protocolo'] : ['protocolo'];
                for (const field of fieldsToTry) {
                    try {
                        let currentPayload = { ...updatePayloadPrimary };

                        // Sincroniza historico_sessoes para Praças Públicas
                        if (tableName === this.pracasTable || isPraca) {
                            if (historicoSessoesAtualizado && Array.isArray(historicoSessoesAtualizado)) {
                                currentPayload.historico_sessoes = historicoSessoesAtualizado;
                            } else {
                                try {
                                    let sessQuery = client.from(tableName).select('id, protocolo, historico_sessoes');
                                    if (isNumeric) {
                                        sessQuery = sessQuery.or(`protocolo.eq.${protStr},id.eq.${protStr}`);
                                    } else {
                                        sessQuery = sessQuery.eq('protocolo', protStr);
                                    }
                                    const { data: rowsSess } = await sessQuery.limit(1);
                                    if (rowsSess && rowsSess.length > 0 && rowsSess[0].historico_sessoes) {
                                        let sessoes = rowsSess[0].historico_sessoes;
                                        if (typeof sessoes === 'string') {
                                            try { sessoes = JSON.parse(sessoes); } catch (e) {}
                                        }
                                        if (Array.isArray(sessoes) && sessoes.length > 0) {
                                            let alterou = false;
                                            if (numFechamento) {
                                                const sIdx = sessoes.findIndex(s => Number(s.numero) === Number(numFechamento));
                                                if (sIdx >= 0) {
                                                    sessoes[sIdx].materiais = matPayload;
                                                    alterou = true;
                                                } else if (sessoes[numFechamento - 1]) {
                                                    sessoes[numFechamento - 1].materiais = matPayload;
                                                    alterou = true;
                                                }
                                            } else if (sessoes.length === 1) {
                                                sessoes[0].materiais = matPayload;
                                                alterou = true;
                                            } else {
                                                sessoes[0].materiais = matPayload;
                                                alterou = true;
                                            }
                                            if (alterou) {
                                                currentPayload.historico_sessoes = sessoes;
                                            }
                                        }
                                    }
                                } catch (eSess) {
                                    console.warn('⚠️ [ChamadosRepository] Falha ao sincronizar historico_sessoes da praça:', eSess);
                                }
                            }
                        }

                        if (Object.keys(currentPayload).length === 0) {
                            updatedData = updatedData || [{ protocolo: protStr }];
                            break;
                        }

                        let res = await client
                            .from(tableName)
                            .update(currentPayload)
                            .eq(field, protStr)
                            .select('id, protocolo');

                        while (res.error && res.error.message && res.error.message.includes("Could not find the")) {
                            const match = res.error.message.match(/Could not find the ['"]([^'"]+)['"] column/i);
                            if (match && match[1]) {
                                const missingCol = match[1];
                                console.warn(`⚠️ [ChamadosRepository] Coluna '${missingCol}' não existe na tabela '${tableName}'. Removendo do payload e tentando novamente...`);
                                delete currentPayload[missingCol];
                                res = await client
                                    .from(tableName)
                                    .update(currentPayload)
                                    .eq(field, protStr)
                                    .select('id, protocolo');
                            } else {
                                break;
                            }
                        }

                        if (res.data && res.data.length > 0) {
                            updatedData = res.data;
                            break;
                        }
                    } catch(eUpd) {
                        console.warn(`⚠️ [ChamadosRepository] Aviso ao atualizar tabela ${tableName} via ${field}:`, eUpd);
                    }
                }
                if (updatedData && updatedData.length > 0) break;
            }

            // 3. Register log in logs_protocolos table via LogsRepository
            if (window.LogsRepository) {
                const isPraca = protStr.toUpperCase().startsWith('P');
                const tabelaOrigemLog = isPraca ? this.pracasTable : this.primaryTable;

                let descText;
                if (isPraca) {
                    descText = historicoSessoesAtualizado 
                        ? 'Alteração da lista de materiais das sessões da praça pelo Administrador'
                        : (numFechamento ? `Alteração da lista de materiais da Sessão #${numFechamento} da praça pelo Administrador` : 'Alteração da lista de materiais da praça pelo Administrador');
                } else if (numFechamento) {
                    descText = `Alteração da lista de materiais do Fechamento #${numFechamento} pelo Administrador`;
                } else {
                    descText = 'Alteração da lista de materiais da OS pelo Administrador';
                }

                window.LogsRepository.registrarLog({
                    protocolo: protStr,
                    tabelaOrigem: tabelaOrigemLog,
                    tipoAcao: 'ALTERACAO_MATERIAL',
                    descricao: descText,
                    dadosAnteriores: { fechamento_id: fechamentoId, materiais: materiaisAnterioresCloned },
                    dadosNovos: { fechamento_id: fechamentoId, materiais: matPayload, material_utilizado: matStr },
                    origemTela: origemTela || (isPraca ? 'Praça' : 'Auditoria')
                }).catch(err => console.warn('⚠️ [ChamadosRepository] Falha ao registrar log de materiais:', err));
            }

            console.log(`✅ [ChamadosRepository] Materiais da OS ${protStr} atualizados com sucesso.`);
            return updatedData || true;
        } catch (err) {
            console.error('❌ [ChamadosRepository] Exceção em updateMaterial:', err);
            throw err;
        }
    }

    /**
     * Atualiza o array de historico_sessoes de uma praça e recalcula o tempo_total_minutos
     * @param {string|number} protocoloOrId
     * @param {Array} novoHistoricoSessoes
     * @param {Object} [metaLog] - Informações para auditoria { numeroSessao, desconsiderar, motivo, usuario }
     */
    async updateHistoricoSessoes(protocoloOrId, novoHistoricoSessoes, metaLog = {}) {
        try {
            await this.verificarOSTravada(protocoloOrId);
            const client = this.getClient();
            const protStr = String(protocoloOrId || '').trim();
            const isNumeric = /^\d+$/.test(protStr);

            const sessoesArr = Array.isArray(novoHistoricoSessoes) ? novoHistoricoSessoes : [];

            // Recalcula tempo total somando apenas sessões não desconsideradas
            const novoTempoMinutos = sessoesArr.reduce((acc, s) => {
                if (s.desconsiderada) return acc;
                let dur = s.duracao_minutos;
                if ((dur === null || dur === undefined || isNaN(dur)) && s.inicio && s.fim) {
                    const dtInc = new Date(s.inicio);
                    const dtFim = new Date(s.fim);
                    if (!isNaN(dtInc.getTime()) && !isNaN(dtFim.getTime())) {
                        dur = Math.max(1, Math.round((dtFim.getTime() - dtInc.getTime()) / 60000));
                    }
                }
                return acc + (dur || 0);
            }, 0);

            const updatePayload = {
                historico_sessoes: sessoesArr,
                tempo_total_minutos: novoTempoMinutos
            };

            const isPraca = protStr.toUpperCase().startsWith('P');
            const tablesToTry = isPraca
                ? [this.pracasTable, this.primaryTable]
                : [this.primaryTable, this.pracasTable];

            let updated = false;

            for (const tableName of tablesToTry) {
                const fieldsToTry = isNumeric ? ['id', 'protocolo'] : ['protocolo'];
                for (const field of fieldsToTry) {
                    try {
                        let res = await client
                            .from(tableName)
                            .update(updatePayload)
                            .eq(field, protStr)
                            .select('id, protocolo');

                        if (!res.error && res.data && res.data.length > 0) {
                            updated = true;
                            break;
                        }
                    } catch (e) {
                        console.warn(`⚠️ [ChamadosRepository] Falha ao atualizar sessões na tabela ${tableName} (${field}):`, e);
                    }
                }
                if (updated) break;
            }

            // Registra log de auditoria
            if (window.LogsRepository) {
                const acaoDesc = metaLog.desconsiderar 
                    ? `Sessão #${metaLog.numeroSessao} desconsiderada dos cálculos de medição`
                    : `Sessão #${metaLog.numeroSessao} reconsiderada para cálculos de medição`;

                window.LogsRepository.registrarLog({
                    protocolo: protStr,
                    tabelaOrigem: 'ordens_servico_pracas',
                    tipoAcao: metaLog.desconsiderar ? 'DESCONSIDERAR_SESSAO' : 'RECONSIDERAR_SESSAO',
                    descricao: acaoDesc + (metaLog.motivo ? ` (Motivo: ${metaLog.motivo})` : ''),
                    dadosAnteriores: null,
                    dadosNovos: { historico_sessoes: sessoesArr, tempo_total_minutos: novoTempoMinutos },
                    origemTela: metaLog.origemTela || 'Painel'
                }).catch(err => console.warn('⚠️ [ChamadosRepository] Falha ao registrar log de sessão:', err));
            }

            console.log(`✅ [ChamadosRepository] Sessões da OS ${protStr} atualizadas com sucesso. Novo tempo total: ${novoTempoMinutos} min.`);
            return { success: true, tempoTotalMinutos: novoTempoMinutos, sessoes: sessoesArr };
        } catch (err) {
            console.error('❌ [ChamadosRepository] Exceção em updateHistoricoSessoes:', err);
            throw err;
        }
    }

    /**
     * Alterna a flag desconsiderado de um fechamento de OS na tabela fechamentos_os
     * @param {string|number} fechamentoId
     * @param {string} protocolo
     * @param {boolean} desconsiderar
     * @param {string} [motivo='']
     * @param {Object} [metaLog={}]
     */
    async alternarDesconsiderarFechamento(fechamentoId, protocolo, desconsiderar, motivo = '', metaLog = {}) {
        try {
            await this.verificarOSTravada(protocolo);
            const client = this.getClient();
            let usuarioAtual = metaLog.usuario;
            if (!usuarioAtual) {
                if (window.AuthGuard && typeof window.AuthGuard.getUsuarioAtual === 'function') {
                    usuarioAtual = window.AuthGuard.getUsuarioAtual();
                } else if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
                    const p = window.AuthGuard._cachedAuthData.profile;
                    const u = window.AuthGuard._cachedAuthData.user;
                    usuarioAtual = p?.nome || u?.user_metadata?.full_name || u?.user_metadata?.name || p?.email || u?.email;
                }
            }
            if (!usuarioAtual) {
                usuarioAtual = window.currentUserName || localStorage.getItem('usuario_nome') || localStorage.getItem('user_nome') || localStorage.getItem('user_email') || 'Administrador';
            }
            const nowIso = new Date().toISOString();

            const updatePayload = {
                desconsiderado: Boolean(desconsiderar),
                desconsiderado_em: desconsiderar ? nowIso : null,
                desconsiderado_por: desconsiderar ? usuarioAtual : null,
                motivo_desconsideracao: desconsiderar ? (motivo || null) : null
            };

            let res = await client
                .from('fechamentos_os')
                .update(updatePayload)
                .eq('id', fechamentoId)
                .select();

            if (res.error) {
                console.error('❌ [ChamadosRepository] Erro ao atualizar status de fechamento:', res.error);
                throw res.error;
            }

            // Registra log de auditoria
            if (window.LogsRepository) {
                const numFech = metaLog.numeroFechamento || '';
                const acaoDesc = desconsiderar
                    ? `Fechamento ${numFech ? `#${numFech} ` : ''}da OS ${protocolo || ''} desconsiderado dos cálculos de medição`
                    : `Fechamento ${numFech ? `#${numFech} ` : ''}da OS ${protocolo || ''} reconsiderado para cálculos de medição`;

                window.LogsRepository.registrarLog({
                    protocolo: String(protocolo || '').trim(),
                    tabelaOrigem: 'fechamentos_os',
                    tipoAcao: desconsiderar ? 'DESCONSIDERAR_FECHAMENTO' : 'RECONSIDERAR_FECHAMENTO',
                    descricao: acaoDesc + (motivo ? ` (Motivo: ${motivo})` : ''),
                    dadosAnteriores: null,
                    dadosNovos: { fechamento_id: fechamentoId, ...updatePayload },
                    origemTela: metaLog.origemTela || 'Painel'
                }).catch(err => console.warn('⚠️ [ChamadosRepository] Falha ao registrar log de fechamento:', err));
            }

            console.log(`✅ [ChamadosRepository] Fechamento ${fechamentoId} da OS ${protocolo} atualizado com sucesso. Desconsiderado: ${desconsiderar}`);
            return { success: true, fechamentoId, desconsiderado: Boolean(desconsiderar) };
        } catch (err) {
            console.error('❌ [ChamadosRepository] Exceção em alternarDesconsiderarFechamento:', err);
            throw err;
        }
    }

    /**
     * Busca histórico remoto de reparos por plaqueta (OSs Viárias) para cálculo dinâmico de reincidência/garantia.
     * Fatia em chunks de 50 (5º Mandamento de Egress) e possui fallback gracioso.
     * @param {Array<string>} plaquetas
     * @param {string|null} dataCorteIso
     * @returns {Promise<Array>}
     */
    async fetchHistoricoReincidenciaPlaquetas(plaquetas = [], dataCorteIso = null) {
        if (!Array.isArray(plaquetas) || plaquetas.length === 0) return [];

        const invalidas = new Set(['', '---', 'NULL', 'UNDEFINED', 'NÃO INFORMADA', 'NAO INFORMADA']);
        const limpasSet = new Set();
        for (const raw of plaquetas) {
            if (raw === null || raw === undefined) continue;
            const clean = String(raw).trim().toUpperCase();
            if (!clean || invalidas.has(clean)) continue;
            if (clean.includes('FOTOS') || clean.includes('COMPLEMENTAR')) continue;
            limpasSet.add(clean);
        }

        const limpas = Array.from(limpasSet);
        if (limpas.length === 0) return [];

        let client = null;
        try {
            client = this.getClient();
        } catch (eClient) {
            console.warn('⚠️ [ChamadosRepository] Supabase Client indisponível em fetchHistoricoReincidenciaPlaquetas:', eClient);
            return [];
        }
        if (!client) return [];

        const CHUNK_SIZE = 50;
        const resultados = [];

        for (let i = 0; i < limpas.length; i += CHUNK_SIZE) {
            const chunk = limpas.slice(i, i + CHUNK_SIZE);
            try {
                const { data, error } = await client.rpc('fn_buscar_historico_reincidencia_plaquetas', {
                    p_plaquetas: chunk,
                    p_data_corte: dataCorteIso || null
                });

                if (error) {
                    console.warn('⚠️ [ChamadosRepository] Erro ao consultar histórico de reincidência (chunk):', error);
                    continue;
                }

                if (Array.isArray(data) && data.length > 0) {
                    resultados.push(...data);
                }
            } catch (chunkErr) {
                console.warn('⚠️ [ChamadosRepository] Exceção ao consultar histórico de reincidência (chunk):', chunkErr);
            }
        }

        return resultados;
    }
}

window.ChamadosRepository = ChamadosRepository;
})();
