/**
 * NotificacoesService.js
 * Serviço central de Notificações In-App (Central no Sino do Cabeçalho).
 * Gerencia criação, listagem, leitura individual por usuário e assinatura Realtime.
 */
(function () {
    if (window.NotificacoesService) return;

    function isTabelaAusenteError(err) {
        if (!err) return false;
        const code = String(err.code || '').toUpperCase();
        const msg = String(err.message || err.details || '').toLowerCase();
        return code === '42P01' || code === 'PGRST205' || msg.includes('could not find the table') || (msg.includes('relation') && msg.includes('notificacoes'));
    }

    const NotificacoesService = {
        _realtimeChannel: null,
        _realtimeListeners: new Set(),
        _cachedContext: null,
        _tabelaAusente: false,

        /**
         * Resolve os dados do usuário autenticado atual (id, role, nome, email)
         */
        async getContextoUsuario(forceRefresh = false) {
            if (this._cachedContext && !forceRefresh && this._cachedContext.userId) {
                return this._cachedContext;
            }

            let userId = null;
            let role = '';
            let nome = '';
            let email = '';

            try {
                if (window.AuthGuard) {
                    if (!window.AuthGuard._cachedAuthData && typeof window.AuthGuard.requireAuth === 'function') {
                        try { await window.AuthGuard.requireAuth(); } catch (e) {}
                    }
                    const authData = window.AuthGuard._cachedAuthData;
                    if (authData) {
                        const u = authData.user || {};
                        const p = authData.profile || {};
                        userId = u.id || p.id || null;
                        email = p.email || u.email || '';
                        nome = p.nome || u.user_metadata?.full_name || u.user_metadata?.name || email || 'Usuário';
                        if (typeof window.AuthGuard.getUserRole === 'function') {
                            role = window.AuthGuard.getUserRole(u, p) || '';
                        }
                    }
                }

                if ((!userId || !role) && window.supabaseClient) {
                    const { data: { session } } = await window.supabaseClient.auth.getSession();
                    if (session && session.user) {
                        const u = session.user;
                        userId = userId || u.id;
                        email = email || u.email || '';
                        nome = nome || u.user_metadata?.full_name || u.user_metadata?.name || email || 'Usuário';
                        if (!role && window.AuthGuard && typeof window.AuthGuard.getUserRole === 'function') {
                            role = window.AuthGuard.getUserRole(u, null) || '';
                        }
                    }
                }
            } catch (e) {
                console.warn('⚠️ [NotificacoesService] Não foi possível resolver contexto do usuário:', e);
            }

            if (!role) {
                role = (localStorage.getItem('user_role') || 'operador').toLowerCase().trim();
            }
            if (!nome) {
                nome = localStorage.getItem('usuario_nome') || localStorage.getItem('user_nome') || email || 'Usuário';
            }

            this._cachedContext = {
                userId,
                role: String(role).toLowerCase().trim(),
                nome: String(nome).trim(),
                email: String(email).trim()
            };
            return this._cachedContext;
        },

        /**
         * Verifica se uma notificação pertence ao usuário/perfil informado
         */
        notificacaoEhParaUsuario(notif, ctx) {
            if (!notif || !ctx) return false;
            const targetRole = (notif.destinatario_role || '').toLowerCase().trim();
            if (targetRole === 'todos') return true;
            if (targetRole && ctx.role && targetRole === ctx.role) return true;
            if (notif.destinatario_user_id && ctx.userId && notif.destinatario_user_id === ctx.userId) return true;
            return false;
        },

        /**
         * Cria e encaminha uma nova notificação do sistema.
         * Falha silenciosamente (com console.warn) para nunca interromper a operação principal.
         */
        async criarNotificacao({
            tipo,
            titulo,
            mensagem,
            severidade = 'info',
            destinatarioRole = null,
            destinatarioUserId = null,
            protocolo = null,
            linkDestino = null,
            metadata = {},
            autorNome = null
        } = {}) {
            if (!window.supabaseClient) {
                console.warn('⚠️ [NotificacoesService] Supabase Client indisponível ao criar notificação.');
                return { success: false, reason: 'no_client' };
            }
            if (!tipo || !titulo || !mensagem) {
                console.warn('⚠️ [NotificacoesService] Campos obrigatórios ausentes ao criar notificação.');
                return { success: false, reason: 'invalid_payload' };
            }
            if (!destinatarioRole && !destinatarioUserId) {
                console.warn('⚠️ [NotificacoesService] Informe destinatarioRole ou destinatarioUserId.');
                return { success: false, reason: 'missing_target' };
            }

            try {
                const ctx = await this.getContextoUsuario();
                const payload = {
                    tipo: String(tipo).trim(),
                    titulo: String(titulo).trim(),
                    mensagem: String(mensagem).trim(),
                    severidade: ['info', 'warning', 'error', 'success'].includes(severidade) ? severidade : 'info',
                    destinatario_role: destinatarioRole ? String(destinatarioRole).toLowerCase().trim() : null,
                    destinatario_user_id: destinatarioUserId || null,
                    protocolo: protocolo ? String(protocolo).replace(/^#/, '').trim() : null,
                    link_destino: linkDestino || null,
                    metadata: metadata && typeof metadata === 'object' ? metadata : {},
                    autor_user_id: ctx.userId || null,
                    autor_nome: autorNome || ctx.nome || 'Sistema'
                };

                const { data, error } = await window.supabaseClient
                    .from('notificacoes')
                    .insert(payload)
                    .select('id, tipo, titulo, criado_em')
                    .maybeSingle();

                if (error) {
                    if (isTabelaAusenteError(error)) {
                        this._tabelaAusente = true;
                        console.warn('ℹ️ [NotificacoesService] Tabela "notificacoes" ainda não existe no banco. Execute scripts/sql/03_notificacoes_sistema.sql.');
                        return { success: false, tabelaAusente: true, error };
                    }
                    console.warn('⚠️ [NotificacoesService] Erro ao registrar notificação:', error);
                    return { success: false, error };
                }

                return { success: true, data };
            } catch (err) {
                console.warn('⚠️ [NotificacoesService] Exceção ao criar notificação:', err);
                return { success: false, error: err };
            }
        },

        /**
         * Lista as notificações destinadas ao usuário autenticado atual,
         * já enriquecidas com o flag booleano `lida` por usuário.
         */
        async listarNotificacoes({ limite = 30 } = {}) {
            if (!window.supabaseClient) {
                return { itens: [], naoLidas: 0, tabelaAusente: false };
            }

            const ctx = await this.getContextoUsuario();
            if (!ctx.userId && !ctx.role) {
                return { itens: [], naoLidas: 0, tabelaAusente: false };
            }

            try {
                const filtrosOr = [];
                if (ctx.role) {
                    filtrosOr.push(`destinatario_role.eq.${ctx.role}`);
                }
                filtrosOr.push('destinatario_role.eq.todos');
                if (ctx.userId) {
                    filtrosOr.push(`destinatario_user_id.eq.${ctx.userId}`);
                }

                const { data: rows, error } = await window.supabaseClient
                    .from('notificacoes')
                    .select('id, tipo, titulo, mensagem, severidade, destinatario_role, destinatario_user_id, protocolo, link_destino, metadata, autor_nome, criado_em')
                    .or(filtrosOr.join(','))
                    .order('criado_em', { ascending: false })
                    .limit(limite);

                if (error) {
                    if (isTabelaAusenteError(error)) {
                        this._tabelaAusente = true;
                        return { itens: [], naoLidas: 0, tabelaAusente: true };
                    }
                    console.warn('⚠️ [NotificacoesService] Erro ao buscar notificações:', error);
                    return { itens: [], naoLidas: 0, tabelaAusente: false, error };
                }

                this._tabelaAusente = false;
                const lista = Array.isArray(rows) ? rows : [];
                if (lista.length === 0) {
                    return { itens: [], naoLidas: 0, tabelaAusente: false };
                }

                let lidasSet = new Set();
                if (ctx.userId) {
                    const ids = lista.map(n => n.id);
                    const { data: leituras, error: leiturasErr } = await window.supabaseClient
                        .from('notificacoes_leituras')
                        .select('notificacao_id')
                        .eq('user_id', ctx.userId)
                        .in('notificacao_id', ids);

                    if (!leiturasErr && Array.isArray(leituras)) {
                        lidasSet = new Set(leituras.map(l => l.notificacao_id));
                    }
                }

                const itens = lista.map(n => ({
                    ...n,
                    lida: lidasSet.has(n.id)
                }));
                const naoLidas = itens.reduce((acc, n) => acc + (n.lida ? 0 : 1), 0);

                return { itens, naoLidas, tabelaAusente: false };
            } catch (err) {
                console.warn('⚠️ [NotificacoesService] Exceção ao listar notificações:', err);
                return { itens: [], naoLidas: 0, tabelaAusente: false, error: err };
            }
        },

        /**
         * Marca uma notificação específica como lida para o usuário atual
         */
        async marcarComoLida(notificacaoId) {
            if (!window.supabaseClient || !notificacaoId) return false;
            const ctx = await this.getContextoUsuario();
            if (!ctx.userId) return false;

            try {
                const { error } = await window.supabaseClient
                    .from('notificacoes_leituras')
                    .upsert(
                        {
                            notificacao_id: notificacaoId,
                            user_id: ctx.userId,
                            lida_em: new Date().toISOString()
                        },
                        { onConflict: 'notificacao_id,user_id', ignoreDuplicates: true }
                    );

                if (error) {
                    console.warn('⚠️ [NotificacoesService] Erro ao marcar como lida:', error);
                    return false;
                }
                return true;
            } catch (err) {
                console.warn('⚠️ [NotificacoesService] Exceção ao marcar como lida:', err);
                return false;
            }
        },

        /**
         * Marca várias notificações como lidas em lote para o usuário atual
         */
        async marcarTodasComoLidas(notificacaoIds = []) {
            if (!window.supabaseClient || !Array.isArray(notificacaoIds) || notificacaoIds.length === 0) {
                return false;
            }
            const ctx = await this.getContextoUsuario();
            if (!ctx.userId) return false;

            try {
                const agora = new Date().toISOString();
                const registros = notificacaoIds.map(id => ({
                    notificacao_id: id,
                    user_id: ctx.userId,
                    lida_em: agora
                }));

                const { error } = await window.supabaseClient
                    .from('notificacoes_leituras')
                    .upsert(registros, { onConflict: 'notificacao_id,user_id', ignoreDuplicates: true });

                if (error) {
                    console.warn('⚠️ [NotificacoesService] Erro ao marcar todas como lidas:', error);
                    return false;
                }
                return true;
            } catch (err) {
                console.warn('⚠️ [NotificacoesService] Exceção ao marcar todas como lidas:', err);
                return false;
            }
        },

        /**
         * Inscreve listener para novas notificações em tempo real via Supabase Realtime
         */
        async iniciarTempoReal(onNovaNotificacao) {
            if (typeof onNovaNotificacao === 'function') {
                this._realtimeListeners.add(onNovaNotificacao);
            }

            if (this._realtimeChannel || !window.supabaseClient || typeof window.supabaseClient.channel !== 'function') {
                return;
            }

            const ctx = await this.getContextoUsuario();
            if (!ctx.userId && !ctx.role) return;

            try {
                const channelName = `notificacoes-in-app-${ctx.userId || ctx.role}`;
                this._realtimeChannel = window.supabaseClient
                    .channel(channelName)
                    .on(
                        'postgres_changes',
                        { event: 'INSERT', schema: 'public', table: 'notificacoes' },
                        (payload) => {
                            const nova = payload?.new;
                            if (!nova) return;
                            if (!this.notificacaoEhParaUsuario(nova, ctx)) return;

                            const item = { ...nova, lida: false };
                            this._realtimeListeners.forEach((cb) => {
                                try { cb(item); } catch (e) {}
                            });
                        }
                    )
                    .subscribe();
            } catch (err) {
                console.warn('⚠️ [NotificacoesService] Realtime indisponível para notificações:', err);
            }
        },

        /**
         * Helper padronizado para notificar manutentores sobre glosas (aplicada, anistiada ou reativada)
         */
        async notificarGlosa({
            acao = 'aplicada',
            protocolo,
            nomeGlosa = 'Glosa Contratual',
            percentual = 0,
            artigoTR = '',
            motivo = '',
            origemTela = 'Sistema'
        } = {}) {
            const protocoloReal = String(protocolo || '').replace(/^#/, '').trim();
            if (!protocoloReal) return { success: false, reason: 'missing_protocolo' };

            const nomeLimpo = String(nomeGlosa || 'Glosa Contratual').trim();
            const percNum = Number(percentual) || 0;
            const percTexto = percNum > 0 ? ` (-${percNum}%)` : '';
            const motivoLimpo = String(motivo || '').trim();

            let tipo = 'glosa_aplicada';
            let severidade = 'error';
            let titulo = `Glosa aplicada${percTexto}`;
            let mensagem = `Glosa "${nomeLimpo}"${percTexto} aplicada na OS #${protocoloReal} (${origemTela}).${motivoLimpo ? ` Motivo: ${motivoLimpo}` : ''}`;

            if (acao === 'anistiada') {
                tipo = 'glosa_anistiada';
                severidade = 'success';
                titulo = `Glosa anistiada${percTexto}`;
                mensagem = `A glosa "${nomeLimpo}"${percTexto} da OS #${protocoloReal} foi anistiada (${origemTela}).${motivoLimpo ? ` Justificativa: ${motivoLimpo}` : ''}`;
            } else if (acao === 'reativada') {
                tipo = 'glosa_reativada';
                severidade = 'warning';
                titulo = `Glosa reativada${percTexto}`;
                mensagem = `A glosa "${nomeLimpo}"${percTexto} da OS #${protocoloReal} foi reativada (${origemTela}).`;
            }

            return await this.criarNotificacao({
                tipo,
                titulo,
                mensagem,
                severidade,
                destinatarioRole: 'manutentor',
                protocolo: protocoloReal,
                linkDestino: `Painel-Manutentor.html?protocolo=${encodeURIComponent(protocoloReal)}`,
                metadata: {
                    entidade: 'glosa',
                    acao,
                    nome_glosa: nomeLimpo,
                    percentual: percNum,
                    artigo_tr: artigoTR || null,
                    motivo: motivoLimpo || null,
                    origem_tela: origemTela
                }
            });
        },

        /**
         * Formata timestamp ISO em texto amigável em português
         */
        formatarTempoRelativo(isoString) {
            if (!isoString) return '';
            const data = new Date(isoString);
            if (isNaN(data.getTime())) return '';

            const agora = new Date();
            const diffSeg = Math.floor((agora.getTime() - data.getTime()) / 1000);

            if (diffSeg < 60) return 'Agora mesmo';
            const diffMin = Math.floor(diffSeg / 60);
            if (diffMin < 60) return `há ${diffMin} min`;
            const diffHoras = Math.floor(diffMin / 60);
            if (diffHoras < 24) return `há ${diffHoras} h`;

            const horaStr = data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            const ontem = new Date(agora);
            ontem.setDate(agora.getDate() - 1);
            if (data.toDateString() === ontem.toDateString()) {
                return `Ontem às ${horaStr}`;
            }

            const diaStr = data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
            return `${diaStr} às ${horaStr}`;
        }
    };

    window.NotificacoesService = NotificacoesService;
})();
