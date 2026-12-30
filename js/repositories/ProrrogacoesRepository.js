(function() {
    if (window.ProrrogacoesRepository) return;

    class ProrrogacoesRepository {
        constructor() {
            this.tableName = 'solicitacoes_prorrogacao';
        }

        getClient() {
            if (!window.supabaseClient) {
                throw new Error('Supabase client não está inicializado.');
            }
            return window.supabaseClient;
        }

        async listarPendentes({ tipos = null } = {}) {
            const client = this.getClient();
            let query = client
                .from(this.tableName)
                .select('*')
                .eq('status', 'pendente');

            if (Array.isArray(tipos) && tipos.length > 0) {
                query = query.in('tipo', tipos);
            }

            const { data, error } = await query.order('criado_em', { ascending: false });

            if (error) throw error;
            return data || [];
        }

        async listarTodas({ limite = 100, tipos = null } = {}) {
            const client = this.getClient();
            let query = client
                .from(this.tableName)
                .select('*');

            if (Array.isArray(tipos) && tipos.length > 0) {
                query = query.in('tipo', tipos);
            }

            const { data, error } = await query
                .order('criado_em', { ascending: false })
                .limit(limite);

            if (error) throw error;
            return data || [];
        }

        async listarPorProtocolo(protocolo) {
            if (!protocolo) return [];
            const client = this.getClient();
            const { data, error } = await client
                .from(this.tableName)
                .select('*')
                .contains('protocolos', [String(protocolo).trim()])
                .order('criado_em', { ascending: false });

            if (error) throw error;
            return data || [];
        }

        async criar(payload) {
            const client = this.getClient();
            const { data, error } = await client
                .from(this.tableName)
                .insert([payload])
                .select()
                .single();

            if (error) throw error;
            return data;
        }

        async decidir(id, { status, aprovadorNome, aprovadorEmail, observacaoGestor, diasAprovados = null }) {
            const client = this.getClient();
            const payload = {
                status,
                aprovador_nome: aprovadorNome || null,
                aprovador_email: aprovadorEmail || null,
                observacao_gestor: observacaoGestor || null,
                decidido_em: new Date().toISOString()
            };
            if (diasAprovados !== null && diasAprovados !== undefined) {
                payload.dias_aprovados = parseInt(diasAprovados, 10);
            }
            const { data, error } = await client
                .from(this.tableName)
                .update(payload)
                .eq('id', id)
                .select()
                .single();

            if (error) throw error;
            return data;
        }

        /**
         * Soma diasAdicionais na coluna dias_prorrogados apenas dos protocolos informados.
         * OS travadas para pagamento são ignoradas com segurança.
         */
        async aplicarDiasProrrogadosNasOS(protocolos = [], diasAdicionais = 0) {
            const lista = (Array.isArray(protocolos) ? protocolos : [])
                .map(p => String(p || '').trim())
                .filter(Boolean);
            const dias = Math.max(0, parseInt(diasAdicionais, 10) || 0);
            if (lista.length === 0 || dias === 0) return { atualizadas: 0 };

            const client = this.getClient();
            const tabelas = ['ordens_servico', 'ordens_servico_pracas'];
            let atualizadas = 0;

            for (const tabela of tabelas) {
                const { data: rows, error: errSel } = await client
                    .from(tabela)
                    .select('id, protocolo, dias_prorrogados, travada_pagamento')
                    .in('protocolo', lista);

                if (errSel) {
                    console.warn(`[ProrrogacoesRepository] Erro ao consultar ${tabela}:`, errSel);
                    continue;
                }

                for (const row of (rows || [])) {
                    if (row.travada_pagamento === true) continue;
                    const novoTotal = Math.max(0, Number(row.dias_prorrogados || 0)) + dias;
                    const { error: errUpd } = await client
                        .from(tabela)
                        .update({ dias_prorrogados: novoTotal })
                        .eq('id', row.id);

                    if (!errUpd) {
                        atualizadas++;
                    } else {
                        console.warn(`[ProrrogacoesRepository] Erro ao atualizar ${tabela} #${row.protocolo}:`, errUpd);
                    }
                }
            }

            if (window.chamadosRepository && typeof window.chamadosRepository.clearCache === 'function') {
                window.chamadosRepository.clearCache();
            }

            return { atualizadas };
        }

        /**
         * Busca metadados básicos de uma OS (travada_pagamento, glosas e tabela de origem) pelo protocolo.
         */
        async obterOSPorProtocolo(protocolo) {
            const cleanProt = String(protocolo || '').replace(/^#/, '').trim();
            if (!cleanProt) return null;

            const client = this.getClient();
            const tabelas = ['ordens_servico', 'ordens_servico_pracas'];

            for (const tabela of tabelas) {
                const { data, error } = await client
                    .from(tabela)
                    .select('id, protocolo, glosas, travada_pagamento, status_auditoria')
                    .ilike('protocolo', cleanProt)
                    .limit(1);

                if (!error && Array.isArray(data) && data.length > 0) {
                    return { tabela, row: data[0] };
                }
            }
            return null;
        }

        /**
         * Atualiza o campo JSONB glosas de uma OS específica no Supabase e limpa o cache local.
         */
        async atualizarGlosasOS(tabela, id, glosas) {
            const client = this.getClient();
            const { data, error } = await client
                .from(tabela)
                .update({ glosas })
                .eq('id', id)
                .select()
                .single();

            if (error) throw error;

            if (window.chamadosRepository && typeof window.chamadosRepository.clearCache === 'function') {
                window.chamadosRepository.clearCache();
            }

            return data;
        }

        /**
         * Reseta status_auditoria para 'Pendente' e limpa data_conclusao_auditoria na OS.
         */
        async resetarStatusAuditoriaOS(tabela, id) {
            const client = this.getClient();
            const { data, error } = await client
                .from(tabela)
                .update({
                    status_auditoria: 'Pendente',
                    data_conclusao_auditoria: null
                })
                .eq('id', id)
                .select('id, protocolo, status_auditoria')
                .single();

            if (error) throw error;

            if (window.chamadosRepository && typeof window.chamadosRepository.clearCache === 'function') {
                window.chamadosRepository.clearCache();
            }

            return data;
        }
    }

    window.ProrrogacoesRepository = ProrrogacoesRepository;
    window.prorrogacoesRepository = new ProrrogacoesRepository();
})();
