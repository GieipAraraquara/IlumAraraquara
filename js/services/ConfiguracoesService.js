/**
 * Repositório e Serviço de Configurações do Sistema
 * Gerencia persistência no Supabase e cache local em memória/sessão.
 */

class ConfiguracoesService {
    static get FERIADOS_PADRAO_ARARAQUARA() {
        return [
            { data: '01-01', descricao: 'Confraternização Universal', recorrente: true },
            { data: '04-21', descricao: 'Tiradentes', recorrente: true },
            { data: '05-01', descricao: 'Dia do Trabalhador', recorrente: true },
            { data: '07-09', descricao: 'Revolução Constitucionalista (SP)', recorrente: true },
            { data: '08-22', descricao: 'Aniversário de Araraquara', recorrente: true },
            { data: '09-07', descricao: 'Independência do Brasil', recorrente: true },
            { data: '10-12', descricao: 'Nossa Senhora Aparecida', recorrente: true },
            { data: '11-02', descricao: 'Finados', recorrente: true },
            { data: '11-15', descricao: 'Proclamação da República', recorrente: true },
            { data: '11-20', descricao: 'Dia da Consciência Negra', recorrente: true },
            { data: '12-25', descricao: 'Natal', recorrente: true }
        ];
    }

    constructor() {
        this.cache = null;
        this.tableName = 'configuracoes_sistema';
        this.defaultValues = {
            id: 1,
            // Novo modelo contratual (Itens 7.1.1, 7.1.2, 7.1.3)
            prazo_corretivo_dias: 2,
            prazo_rotina_dias: 7,
            prazo_emergencia_dias: 2,
            tipo_contagem_corretivo: 'uteis',
            tipo_contagem_emergencia: 'uteis',
            tipo_contagem_rotina: 'uteis',
            emergencia_usar_prazo_corretivo: false,
            tipo_contagem_prazo: 'uteis',
            alerta_vencimento_horas: 24,
            alerta_critico_horas: 6,
            feriados_sla: ConfiguracoesService.FERIADOS_PADRAO_ARARAQUARA.map(f => ({ ...f })),
            // Campos legados mantidos por compatibilidade retroativa
            prazo_baixa_prioridade_dias: 7,
            prazo_normal_dias: 2,
            prazo_alta_prioridade_dias: 2,
            prazo_urgente_horas: 48,
            prazo_emergencia_horas: 48,
            alerta_vencimento_dias: 1,
            exigir_foto_antes: true,
            exigir_foto_depois: true,
            exigir_geolocalizacao_conclusao: true,
            permitir_conclusao_sem_plaqueta: false,
            prazo_tolerancia_contestacao_dias: 5,
            municipio_nome: 'Araraquara',
            orgao_contratante: 'Secretaria Municipal de Obras e Serviços Públicos',
            numero_contrato: 'Contrato nº 042/2024',
            empresa_executora: 'Consórcio Ilumina Araraquara',
            email_notificacoes: '',
            notificar_abertura_os: true,
            notificar_os_atrasada: true,
            notificar_relatorio_mensal: false,
            marcas_luminaria_viaria: ['INSIGHT'],
            marcas_rele_padrao: ['EXATRON'],
            nomes_operadores_emergencia: ['IGOR', 'FERNANDO', 'CARLOS', 'ANA', 'ERNESTO', 'VALTER'],
            whitelist_materiais_viaria: [
                { termo: 'rele fotoeletrico', descricao: 'Relé Fotoelétrico', max_por_ponto: 1 },
                { termo: 'fita em aco inoxidavel', descricao: 'Fita em Aço Inox (Fechometal)', max_por_ponto: 2 },
                { termo: 'conector perfurante', descricao: 'Conector Perfurante (CDP)', max_por_ponto: 2 },
                { termo: 'luminaria publica led', descricao: 'Luminária Pública LED Retangular', max_por_ponto: 1 },
                { termo: 'placa de identificacao', descricao: 'Placa de Identificação / Plaqueta', max_por_ponto: 1 },
                { termo: 'plaqueta', descricao: 'Plaqueta de Identificação', max_por_ponto: 1 },
                { termo: 'servico de manutencao em iluminacao publica viaria', descricao: 'Serviço de Manutenção Viária (Poste CPFL)', max_por_ponto: 1 },
                { termo: 'servico de troca de rele', descricao: 'Serviço de Troca de Relé Viária', max_por_ponto: 1 },
                { termo: 'servico de instalacao de plaqueta', descricao: 'Serviço de Instalação de Plaqueta Viária', max_por_ponto: 1 },
                { termo: 'servico de poda de arvore', descricao: 'Serviço de Poda de Árvore (Munk)', max_por_ponto: 1 },
                { termo: 'braco para iluminacao publica', descricao: 'Braço Metálico Galvanizado', max_por_ponto: 1 },
                { termo: 'cabo de cobre', descricao: 'Cabo de Cobre de Ligação', max_por_ponto: 0 }
            ]
        };
    }

    /**
     * Obtém o cliente Supabase disponível
     */
    getClient() {
        return window.supabaseClient || (window.supabase ? window.supabase : null);
    }

    /**
     * Carrega as configurações do Supabase (com fallback e cache)
     * @param {boolean} forceReload Forçar busca no Supabase ignorando cache
     */
    async obterConfiguracoes(forceReload = false) {
        if (!forceReload && this.cache) {
            return this.cache;
        }

        const client = this.getClient();
        if (!client) {
            console.warn('⚠️ [ConfiguracoesService] Supabase client não encontrado. Usando padrões.');
            this.cache = { ...this.defaultValues };
            return this.cache;
        }

        try {
            const { data, error } = await client
                .from(this.tableName)
                .select('*')
                .eq('id', 1)
                .maybeSingle();

            if (error) {
                console.error('❌ [ConfiguracoesService] Erro ao carregar configurações:', error);
                throw error;
            }

            if (data) {
                const merged = { ...this.defaultValues, ...data };
                // Normaliza feriados_sla (JSONB ou string)
                if (typeof merged.feriados_sla === 'string') {
                    try { merged.feriados_sla = JSON.parse(merged.feriados_sla); } catch (e) { merged.feriados_sla = []; }
                }
                if (!Array.isArray(merged.feriados_sla) || merged.feriados_sla.length === 0) {
                    // Se o banco ainda não tem a coluna feriados_sla, tenta recuperar fallback local ou padrão
                    try {
                        const localFeriados = localStorage.getItem('sistema_os_feriados_sla_fallback');
                        if (localFeriados) {
                            const parsed = JSON.parse(localFeriados);
                            if (Array.isArray(parsed)) merged.feriados_sla = parsed;
                        }
                    } catch (e) {}
                    if (!Array.isArray(merged.feriados_sla) || merged.feriados_sla.length === 0) {
                        merged.feriados_sla = ConfiguracoesService.FERIADOS_PADRAO_ARARAQUARA.map(f => ({ ...f }));
                    }
                }
                this.cache = merged;
            } else {
                this.cache = { ...this.defaultValues };
            }

            // Publica no window para acesso universal
            window.AppSettings = this.cache;
            return this.cache;
        } catch (err) {
            console.warn('⚠️ [ConfiguracoesService] Falha na consulta, aplicando padrões:', err.message);
            this.cache = { ...this.defaultValues };
            window.AppSettings = this.cache;
            return this.cache;
        }
    }

    /**
     * Atualiza as configurações no Supabase
     * @param {Object} novosValores 
     */
    async salvarConfiguracoes(novosValores) {
        const client = this.getClient();
        if (!client) {
            throw new Error('Supabase client não está inicializado.');
        }

        const payload = {
            ...novosValores,
            id: 1,
            updated_at: new Date().toISOString()
        };

        // Mantém fallback local de feriados caso o SQL 08 ainda não tenha sido aplicado no banco
        try {
            if (Array.isArray(payload.feriados_sla)) {
                localStorage.setItem('sistema_os_feriados_sla_fallback', JSON.stringify(payload.feriados_sla));
            }
        } catch (e) {}

        // Identificar usuário logado para auditoria
        try {
            const user = window.AuthGuard?._cachedAuthData?.user || (await client.auth.getUser())?.data?.user;
            if (user && user.id) {
                payload.updated_by = String(user.id);
            }
        } catch (e) {
            console.warn('⚠️ Não foi possível obter ID do usuário para auditoria:', e);
        }

        let { data, error } = await client
            .from(this.tableName)
            .upsert(payload, { onConflict: 'id' })
            .select()
            .single();

        // Fallback gracioso caso as novas colunas do SQL 08 ainda não tenham sido criadas no Supabase
        if (error && (error.code === 'PGRST204' || error.code === '42703' || String(error.message || '').includes('column'))) {
            console.warn('⚠️ [ConfiguracoesService] Colunas novas de SLA ainda não existem no Supabase. Execute scripts/sql/08_sla_contratual_feriados.sql. Salvando campos compatíveis...');
            const legacyPayload = { ...payload };
            delete legacyPayload.prazo_corretivo_dias;
            delete legacyPayload.prazo_rotina_dias;
            delete legacyPayload.prazo_emergencia_dias;
            delete legacyPayload.tipo_contagem_corretivo;
            delete legacyPayload.tipo_contagem_emergencia;
            delete legacyPayload.tipo_contagem_rotina;
            delete legacyPayload.emergencia_usar_prazo_corretivo;
            delete legacyPayload.alerta_vencimento_horas;
            delete legacyPayload.feriados_sla;

            const retry = await client
                .from(this.tableName)
                .upsert(legacyPayload, { onConflict: 'id' })
                .select()
                .single();

            if (retry.error) {
                throw retry.error;
            }
            data = { ...retry.data, ...payload };
            error = null;
        }

        if (error) {
            console.error('❌ [ConfiguracoesService] Erro ao salvar configurações:', {
                message: error.message,
                details: error.details,
                hint: error.hint,
                code: error.code
            });
            throw error;
        }

        this.cache = { ...this.defaultValues, ...data };
        window.AppSettings = this.cache;
        return this.cache;
    }
}

window.ConfiguracoesService = new ConfiguracoesService();
