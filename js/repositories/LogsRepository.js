(function() {
    if (window.LogsRepository) return;

    class LogsRepository {
        constructor() {
            this.tableName = 'logs_protocolos';
            this._galeriaPayloads = new Map();
            this._galeriaSeq = 0;
        }

        _abrirGaleriaLog(key, idx = 0) {
            const itens = this._galeriaPayloads?.get(key);
            if (!Array.isArray(itens) || itens.length === 0) return;
            if (typeof window.abrirGaleriaFotosModal === 'function') {
                window.abrirGaleriaFotosModal(itens, idx, 'Provas da Reabertura');
            } else if (itens[idx]?.url) {
                window.open(itens[idx].url, '_blank', 'noopener,noreferrer');
            }
        }

        /**
         * Obtém instância do cliente Supabase de forma segura
         */
        getClient() {
            if (!window.supabaseClient) {
                if (typeof window.obterSupabaseClient === 'function') {
                    return window.obterSupabaseClient();
                }
                return null;
            }
            return window.supabaseClient;
        }

        /**
         * Obtém com segurança as informações do usuário atual logado na sessão
         */
        async getCurrentUserInfo() {
            let email = null;
            let id = null;
            let nome = null;

            try {
                const client = this.getClient();
                if (client && client.auth) {
                    const { data: sessionData } = await client.auth.getSession();
                    const session = sessionData?.session;
                    if (session && session.user) {
                        email = session.user.email || null;
                        id = session.user.id || null;
                        nome = session.user.user_metadata?.full_name || session.user.user_metadata?.name || null;
                    }
                }
            } catch (e) {
                console.warn('⚠️ [LogsRepository] Erro ao obter sessão do usuário:', e);
            }

            if (!email) {
                email = localStorage.getItem('user_email') || localStorage.getItem('supabase_user_email') || null;
            }
            if (!nome) {
                nome = window.currentUserName || localStorage.getItem('usuario_nome') || localStorage.getItem('operador') || null;
            }
            if (!id) {
                id = localStorage.getItem('user_id') || null;
            }

            return { id, email, nome };
        }

        /**
         * Insere um novo registro de log de alteração na tabela logs_protocolos
         * 
         * @param {Object} params
         * @param {string} params.protocolo - Número do protocolo da OS (ex: IP0NNJJ270726 ou PC1FTHT280726)
         * @param {string} [params.tabelaOrigem='ordens_servico'] - Nome da tabela ('ordens_servico' ou 'ordens_servico_pracas')
         * @param {string} params.tipoAcao - Ação executada ('CRIACAO', 'ALTERACAO_STATUS', 'ALTERACAO_PRIORIDADE', 'FINALIZACAO', 'CANCELAMENTO', 'REABERTURA', 'AUDITORIA')
         * @param {string} params.descricao - Descrição resumida da alteração
         * @param {Object} [params.dadosAnteriores=null] - Dados anteriores em JSON
         * @param {Object} [params.dadosNovos=null] - Novos dados em JSON
         * @param {string} [params.origemTela='sistema'] - Tela de onde partiu a ação ('Painel', 'Mapa', 'Finalizar', 'Formulario', 'API')
         */
        async registrarLog({
            protocolo,
            tabelaOrigem = 'ordens_servico',
            tipoAcao,
            descricao,
            dadosAnteriores = null,
            dadosNovos = null,
            origemTela = 'sistema'
        }) {
            if (!protocolo) {
                console.warn('⚠️ [LogsRepository] Protocolo não fornecido para registro de log.');
                return null;
            }

            try {
                const client = this.getClient();
                if (!client) {
                    console.warn('⚠️ [LogsRepository] Supabase client não disponível para gravar log.');
                    return null;
                }

                const user = await this.getCurrentUserInfo();

                const logPayload = {
                    protocolo: String(protocolo).trim(),
                    tabela_origem: tabelaOrigem,
                    tipo_acao: tipoAcao,
                    descricao: descricao,
                    dados_anteriores: dadosAnteriores,
                    dados_novos: dadosNovos,
                    usuario_id: user.id,
                    usuario_email: user.email,
                    usuario_nome: user.nome,
                    origem_tela: origemTela,
                    created_at: new Date().toISOString()
                };

                const { data, error } = await client
                    .from(this.tableName)
                    .insert([logPayload])
                    .select();

                if (error) {
                    console.warn('⚠️ [LogsRepository] Aviso ao salvar log no Supabase:', error.message || error);
                    return null;
                }

                console.log(`📜 [LogsRepository] Log registrado com sucesso para OS ${protocolo} (${tipoAcao}):`, data);
                return data;
            } catch (err) {
                console.error('❌ [LogsRepository] Exceção ao registrar log:', err);
                return null;
            }
        }

        /**
         * Busca os logs registrados para um determinado protocolo em ordem cronológica decrescente
         * @param {string} protocolo
         */
        async buscarLogsPorProtocolo(protocolo) {
            if (!protocolo) return [];

            try {
                const client = this.getClient();
                if (!client) return [];

                const { data, error } = await client
                    .from(this.tableName)
                    .select('*')
                    .eq('protocolo', String(protocolo).trim())
                    .order('created_at', { ascending: false });

                if (error) {
                    console.warn('⚠️ [LogsRepository] Erro ao buscar logs:', error.message || error);
                    return [];
                }

                return data || [];
            } catch (err) {
                console.error('❌ [LogsRepository] Exceção ao buscar logs:', err);
                return [];
            }
        }

        /**
         * Alias para registrarLog
         */
        async inserirLog(params) {
            if (!params) return null;
            return this.registrarLog({
                protocolo: params.protocolo,
                tabelaOrigem: params.tabelaOrigem || params.tabela_origem || 'ordens_servico',
                tipoAcao: params.tipoAcao || params.tipo_acao || 'AUDITORIA',
                descricao: params.descricao || '',
                dadosAnteriores: params.dadosAnteriores || params.dados_anteriores || null,
                dadosNovos: params.dadosNovos || params.dados_novos || null,
                origemTela: params.origemTela || params.origem_tela || 'Painel'
            });
        }

        _escapeHtml(str) {
            return String(str ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        _formatIsoIfDate(val) {
            if (typeof val !== 'string') return null;
            if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) {
                const d = new Date(val);
                if (!isNaN(d.getTime())) {
                    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                }
            }
            return null;
        }

        _formatarAlvoReavaliacao(ref) {
            if (!ref || typeof ref !== 'object') return 'Item de Auditoria';
            if (ref.alvo === 'fechamento') return `Fechamento #${ref.numero_fechamento || 1}`;
            if (ref.alvo === 'sessao') return `Sessão #${ref.numero_sessao || 1}`;
            if (ref.alvo === 'glosa_automatica') {
                const perc = ref.percentual ? ` (-${ref.percentual}%)` : '';
                return `Glosa TR: ${ref.nome || ref.regra_id || 'Automática'}${perc}`;
            }
            if (ref.alvo === 'glosa_manual') {
                const perc = ref.percentual ? ` (-${ref.percentual}%)` : '';
                return `Glosa: ${ref.nome || 'Administrativa'}${perc}`;
            }
            return ref.nome || 'Item de Auditoria';
        }

        _parseMaterialsLog(dataVal) {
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
                    try { mat = JSON.parse(trimmed); } catch (e) { mat = [trimmed]; }
                } else if (trimmed) {
                    mat = [trimmed];
                } else {
                    mat = [];
                }
            }
            if (!Array.isArray(mat)) mat = mat ? [mat] : [];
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
        }

        /**
         * Renderiza um card padronizado, legível e livre de ruído técnico para qualquer registro de logs_protocolos.
         * Compartilhado entre OSController e Medicao.
         */
        renderLogCard(log) {
            if (!log) return '';
            const esc = (s) => this._escapeHtml(s);
            const tipo = String(log.tipo_acao || 'LOG').trim().toUpperCase();

            const ACTION_META = {
                'CRIACAO': { label: 'Abertura da OS', icon: 'add_circle', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
                'ALTERACAO_STATUS': { label: 'Alteração de Status', icon: 'swap_horiz', badge: 'bg-purple-50 text-purple-800 border-purple-200' },
                'ALTERACAO_PRIORIDADE': { label: 'Alteração de Prioridade', icon: 'flag', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
                'ALTERACAO_MATERIAL': { label: 'Edição de Materiais', icon: 'inventory_2', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
                'ALTERACAO_MATERIAL_EM_LOTE': { label: 'Substituição em Lote', icon: 'dynamic_feed', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
                'FINALIZACAO': { label: 'Finalização', icon: 'task_alt', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                'CANCELAMENTO': { label: 'Cancelamento', icon: 'cancel', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
                'REABERTURA': { label: 'Reabertura', icon: 'replay', badge: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
                'AUDITORIA': { label: 'Auditoria', icon: 'fact_check', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
                'OBSERVACAO': { label: 'Observação', icon: 'comment', badge: 'bg-amber-50 text-amber-900 border-amber-200' },
                'TRAVA_PAGAMENTO_MEDICAO': { label: 'Trava de Medição', icon: 'lock', badge: 'bg-slate-100 text-slate-800 border-slate-300' },
                'DESCONSIDERAR_FECHAMENTO': { label: 'Fechamento Desconsiderado', icon: 'block', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
                'RECONSIDERAR_FECHAMENTO': { label: 'Fechamento Reconsiderado', icon: 'undo', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                'DESCONSIDERAR_SESSAO': { label: 'Sessão Desconsiderada', icon: 'block', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
                'RECONSIDERAR_SESSAO': { label: 'Sessão Reconsiderada', icon: 'undo', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                'CORRECAO_PLAQUETA_COORDENADA': { label: 'Correção de Plaqueta / GPS', icon: 'edit_location_alt', badge: 'bg-sky-50 text-sky-800 border-sky-200' },
                'SOLICITACAO_PRORROGACAO': { label: 'Pedido de Prorrogação', icon: 'more_time', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
                'SOLICITACAO_REAVALIACAO': { label: 'Pedido de Reavaliação', icon: 'rate_review', badge: 'bg-purple-50 text-purple-800 border-purple-200' },
                'REAVALIACAO_APROVADA': { label: 'Reavaliação Aprovada', icon: 'check_circle', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                'REAVALIACAO_REJEITADA': { label: 'Reavaliação Rejeitada', icon: 'highlight_off', badge: 'bg-rose-50 text-rose-800 border-rose-200' }
            };

            const meta = ACTION_META[tipo] || {
                label: tipo.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()),
                icon: 'history',
                badge: 'bg-slate-100 text-slate-700 border-slate-300'
            };

            const dataStr = log.created_at
                ? new Date(log.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                : 'Data n/d';
            const userStr = log.usuario_nome || log.usuario_email || 'Sistema';
            const origStr = log.origem_tela ? ` • ${log.origem_tela}` : '';
            const descStr = String(log.descricao || 'Alteração realizada').trim();

            const antObj = (log.dados_anteriores && typeof log.dados_anteriores === 'object') ? log.dados_anteriores : null;
            const novObj = (log.dados_novos && typeof log.dados_novos === 'object') ? log.dados_novos : null;
            const hasAnteriores = log.dados_anteriores !== null && log.dados_anteriores !== undefined;
            const hasNovos = log.dados_novos !== null && log.dados_novos !== undefined;

            let diffHtml = '';
            let ocultarDescricao = false;

            // 1. Reavaliações (Solicitação, Aprovação, Rejeição)
            if (tipo === 'SOLICITACAO_REAVALIACAO' || tipo === 'REAVALIACAO_APROVADA' || tipo === 'REAVALIACAO_REJEITADA') {
                const ref = novObj?.referencia_alvo || null;
                const rotuloAlvo = ref ? this._formatarAlvoReavaliacao(ref) : '';
                const motivoOrig = ref?.motivo_original || '';
                const just = novObj?.justificativa || '';
                const obsGestor = novObj?.observacao_gestor || '';
                const fotos = Array.isArray(novObj?.fotos) ? novObj.fotos.filter(Boolean) : [];

                if (rotuloAlvo || just || obsGestor) {
                    ocultarDescricao = true;
                }

                const boxStyle = tipo === 'REAVALIACAO_APROVADA'
                    ? 'bg-emerald-50/60 border-emerald-200/80 text-emerald-950'
                    : (tipo === 'REAVALIACAO_REJEITADA'
                        ? 'bg-rose-50/60 border-rose-200/80 text-rose-950'
                        : 'bg-purple-50/60 border-purple-200/80 text-purple-950');

                const fotosHtml = fotos.length > 0 ? `
                    <div class="flex items-center gap-1.5 flex-wrap pt-1">
                        ${fotos.map((url, idx) => `
                            <button type="button" onclick="window.open('${esc(url)}', '_blank')" title="Abrir foto ${idx + 1}" class="w-12 h-12 rounded-lg overflow-hidden border border-outline-variant/60 hover:opacity-90 cursor-pointer bg-white">
                                <img src="${esc(url)}" alt="Anexo ${idx + 1}" class="w-full h-full object-cover" />
                            </button>
                        `).join('')}
                    </div>
                ` : '';

                diffHtml = `
                    <div class="mt-1.5 p-2.5 rounded-xl border ${boxStyle} space-y-1.5 text-[11px]">
                        ${rotuloAlvo ? `
                            <div class="flex items-center gap-1.5 font-bold">
                                <span class="material-symbols-outlined text-[14px]">bookmark</span>
                                <span>Item: ${esc(rotuloAlvo)}</span>
                            </div>
                        ` : ''}
                        ${motivoOrig ? `
                            <div class="text-[10.5px] opacity-80 italic">Motivo original: "${esc(motivoOrig)}"</div>
                        ` : ''}
                        ${just ? `
                            <div class="bg-white/80 px-2.5 py-1.5 rounded-lg border border-black/5 text-slate-800">
                                <b class="text-purple-800">Justificativa:</b> ${esc(just)}
                            </div>
                        ` : ''}
                        ${obsGestor ? `
                            <div class="bg-white/80 px-2.5 py-1.5 rounded-lg border border-black/5 text-slate-800">
                                <b class="${tipo === 'REAVALIACAO_APROVADA' ? 'text-emerald-800' : 'text-rose-800'}">Parecer do Gestor:</b> ${esc(obsGestor)}
                            </div>
                        ` : ''}
                        ${fotosHtml}
                    </div>
                `;
            }
            // 2. Edição de Materiais
            else if (
                tipo === 'ALTERACAO_MATERIAL' ||
                (antObj && (antObj.materiais !== undefined || antObj.material_utilizado !== undefined)) ||
                (novObj && (novObj.materiais !== undefined || novObj.material_utilizado !== undefined))
            ) {
                const listAnt = this._parseMaterialsLog(log.dados_anteriores);
                const listNova = this._parseMaterialsLog(log.dados_novos);
                diffHtml = `
                    <div class="mt-2 space-y-1.5 text-xs">
                        <div class="p-2 rounded-xl bg-rose-50/60 border border-rose-200/80 space-y-1">
                            <div class="font-bold text-rose-950 text-[10.5px] flex items-center justify-between">
                                <span class="flex items-center gap-1"><span class="material-symbols-outlined text-[14px] text-rose-600">history</span>Anterior (${listAnt.length})</span>
                            </div>
                            ${listAnt.length > 0 ? `
                                <div class="flex flex-wrap gap-1">
                                    ${listAnt.map(m => `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-medium bg-white text-rose-950 border border-rose-200"><span class="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0"></span>${esc(m)}</span>`).join('')}
                                </div>
                            ` : `<div class="text-[10.5px] text-slate-500 italic">Nenhum material anterior.</div>`}
                        </div>
                        <div class="p-2 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-1">
                            <div class="font-bold text-emerald-950 text-[10.5px] flex items-center justify-between">
                                <span class="flex items-center gap-1"><span class="material-symbols-outlined text-[14px] text-emerald-600">check_circle</span>Atualizado (${listNova.length})</span>
                            </div>
                            ${listNova.length > 0 ? `
                                <div class="flex flex-wrap gap-1">
                                    ${listNova.map(m => `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-medium bg-white text-emerald-950 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0"></span>${esc(m)}</span>`).join('')}
                                </div>
                            ` : `<div class="text-[10.5px] text-slate-500 italic">Nenhum material cadastrado.</div>`}
                        </div>
                    </div>
                `;
            }
            // 3. Substituição de Material em Lote
            else if (tipo === 'ALTERACAO_MATERIAL_EM_LOTE' && (antObj || novObj)) {
                const matAnt = antObj?.material_anterior || '';
                const qtdDe = antObj?.quantidade_de;
                const matNov = novObj?.material_novo || '';
                const qtdPara = novObj?.quantidade_para;
                if (matAnt || matNov) {
                    ocultarDescricao = true;
                    diffHtml = `
                        <div class="mt-1.5 p-2 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-[10.5px]">
                            ${matAnt ? `
                                <div class="flex items-start gap-1.5 text-rose-900">
                                    <span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[9.5px] shrink-0">DE</span>
                                    <span class="line-through opacity-85">${qtdDe ? `<b>${esc(qtdDe)}x</b> ` : ''}${esc(matAnt)}</span>
                                </div>
                            ` : ''}
                            ${matNov ? `
                                <div class="flex items-start gap-1.5 text-emerald-900">
                                    <span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[9.5px] shrink-0">PARA</span>
                                    <span class="font-semibold">${qtdPara ? `<b>${esc(qtdPara)}x</b> ` : ''}${esc(matNov)}</span>
                                </div>
                            ` : ''}
                        </div>
                    `;
                }
            }
            // 4. Glosas (manual ou automática)
            else if (
                (novObj && (novObj.percentual !== undefined || novObj.regraId !== undefined || novObj.artigoTR !== undefined)) ||
                (antObj && (antObj.percentual !== undefined || antObj.regraId !== undefined || antObj.artigoTR !== undefined))
            ) {
                ocultarDescricao = true;
                const g = novObj || antObj || {};
                const isRemocao = !novObj && Boolean(antObj);
                const isAnistia = Boolean(g.anistiado);
                const perc = Number(g.percentual ?? g.perc) || 0;
                const nomeGlosa = g.nome || g.regra || (g.regraId === 'atraso_execucao' ? 'Atraso na Conclusão da OS' : (g.regraId === 'sem_plaqueta' ? 'Ausência/Avaria de Plaqueta' : 'Glosa Administrativa'));
                const artTR = g.artigoTR ? `(${g.artigoTR})` : '';
                const justAnistia = g.justificativa_anistia || (isAnistia ? g.justificativa : '');

                diffHtml = `
                    <div class="mt-1.5 p-2.5 rounded-xl ${isRemocao ? 'bg-slate-50 border border-slate-200' : (isAnistia ? 'bg-emerald-50/60 border border-emerald-200/80' : 'bg-rose-50/60 border border-rose-200/80')} space-y-1.5 text-xs">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <div class="flex items-center gap-1.5 font-bold text-slate-800 text-[11px]">
                                <span class="material-symbols-outlined text-[15px] ${isRemocao ? 'text-slate-500' : (isAnistia ? 'text-emerald-600' : 'text-rose-600')}">
                                    ${isRemocao ? 'delete' : (isAnistia ? 'verified' : 'gavel')}
                                </span>
                                <span>${esc(nomeGlosa)}</span>
                                ${artTR ? `<span class="text-[10px] text-slate-500 font-normal">${esc(artTR)}</span>` : ''}
                            </div>
                            <span class="px-2 py-0.5 rounded text-[10px] font-bold ${isRemocao ? 'bg-slate-200 text-slate-700 line-through' : (isAnistia ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800 border border-rose-200')}">
                                ${isAnistia ? `Anistiada (-${perc}%)` : (isRemocao ? `Removida (-${perc}%)` : `-${perc}%`)}
                            </span>
                        </div>
                        ${g.motivo ? `<div class="text-[10.5px] text-slate-700 bg-white/80 px-2 py-1.5 rounded-lg border border-slate-200/60"><b>Motivo:</b> ${esc(g.motivo)}</div>` : ''}
                        ${justAnistia ? `<div class="text-[10.5px] text-emerald-900 bg-emerald-100/50 px-2 py-1.5 rounded-lg border border-emerald-200"><b>Justificativa da Anistia:</b> ${esc(justAnistia)}</div>` : ''}
                    </div>
                `;
            }
            // 5. Desconsiderar / Reconsiderar Fechamento ou Sessão
            else if (
                tipo === 'DESCONSIDERAR_FECHAMENTO' ||
                tipo === 'RECONSIDERAR_FECHAMENTO' ||
                tipo === 'DESCONSIDERAR_SESSAO' ||
                tipo === 'RECONSIDERAR_SESSAO'
            ) {
                const motivo = novObj?.motivo_desconsideracao || novObj?.motivo || '';
                if (motivo && !descStr.includes(motivo)) {
                    const isDesc = tipo.startsWith('DESCONSIDERAR');
                    diffHtml = `
                        <div class="mt-1.5 px-2.5 py-1.5 rounded-lg text-[10.5px] border ${isDesc ? 'bg-rose-50/70 border-rose-200 text-rose-900' : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'}">
                            <b>Motivo:</b> ${esc(motivo)}
                        </div>
                    `;
                }
            }
            // 6. Trava de Pagamento na Medição
            else if (tipo === 'TRAVA_PAGAMENTO_MEDICAO') {
                const periodo = novObj?.medicao_periodo_travado;
                if (periodo && !descStr.includes(periodo)) {
                    diffHtml = `
                        <div class="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10.5px] font-semibold text-slate-700">
                            <span class="material-symbols-outlined text-[13px]">calendar_month</span>
                            <span>Medição ${esc(periodo)}</span>
                        </div>
                    `;
                }
            }
            // 7. Correção de Plaqueta / Coordenada (mostra apenas campos efetivamente alterados)
            else if (tipo === 'CORRECAO_PLAQUETA_COORDENADA' && (antObj || novObj)) {
                const keys = Array.from(new Set([...Object.keys(antObj || {}), ...Object.keys(novObj || {})]));
                const alterados = keys.filter(k => JSON.stringify(antObj?.[k]) !== JSON.stringify(novObj?.[k]));
                if (alterados.length > 0) {
                    diffHtml = `
                        <div class="mt-1.5 flex flex-wrap gap-1.5">
                            ${alterados.map(k => `
                                <div class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-sky-50/70 border border-sky-200 text-[10.5px] flex-wrap">
                                    <span class="font-bold text-sky-900">${esc(k)}:</span>
                                    ${antObj && antObj[k] ? `<span class="px-1.5 py-0.2 rounded bg-rose-50 text-rose-800 border border-rose-200 line-through">${esc(antObj[k])}</span>` : ''}
                                    <span class="material-symbols-outlined text-[12px] text-slate-400">arrow_forward</span>
                                    <span class="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">${esc(novObj?.[k] ?? '—')}</span>
                                </div>
                            `).join('')}
                        </div>
                    `;
                }
            }
            // 7b. Reabertura de OS (justificativa e miniaturas clicáveis de prova)
            else if (
                tipo === 'REABERTURA' ||
                (Array.isArray(novObj?.fotos_reabertura) && novObj.fotos_reabertura.length > 0)
            ) {
                const justReab = String(novObj?.justificativa || novObj?.justificativa_status || '').trim();
                const mostrarJust = Boolean(justReab && !descStr.toLowerCase().includes(justReab.toLowerCase()));
                const fotosReab = Array.isArray(novObj?.fotos_reabertura)
                    ? novObj.fotos_reabertura
                        .map((item) => {
                            if (typeof item === 'string') {
                                const url = item.trim();
                                return url ? { url, comentario: '' } : null;
                            }
                            if (item && typeof item === 'object') {
                                const url = typeof item.url === 'string' ? item.url.trim() : '';
                                const comentario = typeof item.comentario === 'string'
                                    ? item.comentario.trim()
                                    : String(item.comentario || '').trim();
                                return url ? { url, comentario } : null;
                            }
                            return null;
                        })
                        .filter(item => item && (item.url.startsWith('http://') || item.url.startsWith('https://')))
                    : [];

                let fotosHtml = '';
                if (fotosReab.length > 0) {
                    const galeriaKey = `reab_${++this._galeriaSeq}`;
                    if (this._galeriaPayloads.size > 500) {
                        this._galeriaPayloads.clear();
                    }
                    this._galeriaPayloads.set(
                        galeriaKey,
                        fotosReab.map(({ url, comentario }, idx) => ({
                            url,
                            titulo: comentario
                                ? `Prova da Reabertura ${idx + 1} — ${comentario}`
                                : `Prova da Reabertura ${idx + 1}`
                        }))
                    );

                    fotosHtml = `
                        <div class="space-y-1.5">
                            <div class="text-[10px] font-bold text-cyan-900 flex items-center gap-1">
                                <span class="material-symbols-outlined text-[13px]">photo_library</span>
                                <span>Provas da Reabertura (${fotosReab.length})</span>
                            </div>
                            <div class="flex items-start gap-2 flex-wrap">
                                ${fotosReab.map(({ url, comentario }, idx) => {
                                    const thumbUrl = window.cloudinaryService?.otimizarUrl(url, { width: 160 }) || url;
                                    const tituloFoto = comentario
                                        ? `Prova da Reabertura ${idx + 1} — ${comentario}`
                                        : `Prova da Reabertura ${idx + 1}`;
                                    const btnHtml = `
                                        <button type="button" onclick="window.LogsRepository && window.LogsRepository._abrirGaleriaLog('${galeriaKey}', ${idx})" title="${esc(tituloFoto)}" class="w-12 h-12 rounded-lg overflow-hidden border border-cyan-200 hover:border-cyan-400 hover:opacity-90 cursor-pointer bg-white transition-all shadow-2xs shrink-0">
                                            <img src="${esc(thumbUrl)}" alt="${esc(tituloFoto)}" class="w-full h-full object-cover" loading="lazy" />
                                        </button>
                                    `;
                                    if (!comentario) return btnHtml;
                                    return `
                                        <div class="inline-flex items-start gap-2 p-1.5 rounded-lg bg-white/80 border border-cyan-200/70 max-w-full">
                                            ${btnHtml}
                                            <div class="text-[10.5px] leading-snug text-cyan-950 break-words min-w-0 py-0.5">${esc(comentario)}</div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                    `;
                }

                if (mostrarJust || fotosHtml) {
                    diffHtml = `
                        <div class="mt-1.5 p-2.5 rounded-xl bg-cyan-50/60 border border-cyan-200/80 space-y-2 text-[11px]">
                            ${mostrarJust ? `
                                <div class="bg-white/80 px-2.5 py-1.5 rounded-lg border border-cyan-200/60 text-slate-800">
                                    <b class="text-cyan-900">Justificativa:</b> ${esc(justReab)}
                                </div>
                            ` : ''}
                            ${fotosHtml}
                        </div>
                    `;
                }
            }
            // 8. Fallback limpo e compacto para demais tipos (Status, Prioridade, Auditoria, Cancelamento, Reabertura, etc.)
            else if (hasAnteriores || hasNovos) {
                const HIDDEN_KEYS = new Set([
                    'id', 'fechamento_id', 'solicitacao_id', 'historico_sessoes', 'evidencias',
                    'travada_em', 'travada_por', 'travada_pagamento',
                    'desconsiderado', 'desconsiderado_em', 'desconsiderado_por', 'regraId',
                    'fotos_reabertura'
                ]);
                const LABEL_MAP = {
                    'status': 'Status',
                    'justificativa_status': 'Justificativa',
                    'observacao_final': 'Observação',
                    'prioridade': 'Prioridade',
                    'status_auditoria': 'Auditoria',
                    'motivo': 'Motivo',
                    'motivo_aprovacao': 'Motivo da Aprovação',
                    'motivo_desconsideracao': 'Motivo',
                    'numeroFechamento': 'Fechamento',
                    'justificativa': 'Justificativa',
                    'justificativa_anistia': 'Justificativa da Anistia',
                    'anistiado': 'Anistiado',
                    'tempo_total_minutos': 'Tempo Total (min)',
                    'dias_solicitados': 'Dias Solicitados',
                    'medicao_periodo_travado': 'Período Medição',
                    'observacao_gestor': 'Parecer do Gestor'
                };

                const formatVal = (val) => {
                    if (val === null || val === undefined || val === '') return null;
                    if (typeof val === 'boolean') return val ? 'Sim' : 'Não';
                    const iso = this._formatIsoIfDate(val);
                    if (iso) return iso;
                    if (Array.isArray(val)) {
                        if (val.length === 0) return null;
                        return val.map(v => typeof v === 'object' ? (v.nome || v.material || '') : String(v)).filter(Boolean).join(', ');
                    }
                    if (typeof val === 'object') return null;
                    return String(val);
                };

                const aObj = antObj || {};
                const nObj = novObj || {};
                const keys = Array.from(new Set([...Object.keys(aObj), ...Object.keys(nObj)]))
                    .filter(k => !HIDDEN_KEYS.has(k));

                const pills = [];
                for (const k of keys) {
                    const rotulo = LABEL_MAP[k] || k.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                    const vAnt = formatVal(aObj[k]);
                    const vNov = formatVal(nObj[k]);
                    if (vAnt === null && vNov === null) continue;

                    // Se há apenas valor novo e ele já está explícito na descrição, evita duplicar ruído
                    if (vAnt === null && vNov !== null && descStr.toLowerCase().includes(vNov.toLowerCase())) {
                        continue;
                    }

                    if (vAnt !== null && vNov !== null && vAnt !== vNov) {
                        pills.push(`
                            <div class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-[10.5px] flex-wrap">
                                <span class="font-bold text-slate-600">${esc(rotulo)}:</span>
                                <span class="px-1.5 rounded bg-rose-50 text-rose-800 border border-rose-200 line-through">${esc(vAnt)}</span>
                                <span class="material-symbols-outlined text-[12px] text-slate-400">arrow_forward</span>
                                <span class="px-1.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">${esc(vNov)}</span>
                            </div>
                        `);
                    } else if (vNov !== null) {
                        pills.push(`
                            <div class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-[10.5px]">
                                <span class="font-bold text-slate-600">${esc(rotulo)}:</span>
                                <span class="text-slate-800 font-medium">${esc(vNov)}</span>
                            </div>
                        `);
                    }
                }

                if (pills.length > 0) {
                    diffHtml = `<div class="mt-1.5 flex flex-wrap gap-1.5">${pills.join('')}</div>`;
                }
            }

            return `
                <div class="p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/50 space-y-1.5 shadow-2xs text-[11px]">
                    <div class="flex items-center justify-between gap-2 border-b border-outline-variant/20 pb-1.5 flex-wrap">
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${meta.badge}">
                            <span class="material-symbols-outlined text-[13px]">${meta.icon}</span>
                            <span>${esc(meta.label)}</span>
                        </span>
                        <span class="font-mono text-on-surface-variant text-[10px] flex items-center gap-1">
                            <span class="material-symbols-outlined text-[12px]">schedule</span>
                            <span>${dataStr}</span>
                        </span>
                    </div>
                    ${!ocultarDescricao ? `<div class="text-on-surface font-medium leading-relaxed">${esc(descStr)}</div>` : ''}
                    ${diffHtml}
                    <div class="flex items-center justify-between text-[10px] text-on-surface-variant/80 pt-1 border-t border-slate-100">
                        <span class="inline-flex items-center gap-1">
                            <span class="material-symbols-outlined text-[12px] text-slate-400">person</span>
                            <b>${esc(userStr)}</b>${esc(origStr)}
                        </span>
                    </div>
                </div>
            `;
        }
    }

    window.LogsRepository = new LogsRepository();
})();
