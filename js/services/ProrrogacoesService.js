(function() {
    if (window.ProrrogacoesService) return;

    class ProrrogacoesService {
        constructor(repository, cloudinaryService) {
            this.repository = repository || window.prorrogacoesRepository || new window.ProrrogacoesRepository();
            this.cloudinaryService = cloudinaryService || (window.CloudinaryService ? new window.CloudinaryService() : null);
        }

        async getUsuarioAtual() {
            let nome = '';
            let email = '';

            if (window.LogsRepository && typeof window.LogsRepository.getCurrentUserInfo === 'function') {
                try {
                    const info = await window.LogsRepository.getCurrentUserInfo();
                    if (info) {
                        nome = info.nome || '';
                        email = info.email || '';
                    }
                } catch (e) {}
            }

            if (!email && window.supabaseClient && window.supabaseClient.auth) {
                try {
                    const { data } = await window.supabaseClient.auth.getSession();
                    const u = data?.session?.user;
                    if (u) {
                        email = u.email || '';
                        nome = nome || u.user_metadata?.full_name || u.user_metadata?.name || '';
                    }
                } catch (e) {}
            }

            nome = nome || window.currentUserName || localStorage.getItem('usuario_nome') || localStorage.getItem('user_name') || localStorage.getItem('operador') || localStorage.getItem('operador_nome') || '';
            email = email || localStorage.getItem('user_email') || localStorage.getItem('supabase_user_email') || '';

            return { nome: nome || email || 'Usuário', email: email || '' };
        }

        async listarPendentes(opts = {}) {
            return await this.repository.listarPendentes(opts);
        }

        async listarTodas(opts = {}) {
            return await this.repository.listarTodas(opts);
        }

        async listarPorProtocolo(protocolo) {
            return await this.repository.listarPorProtocolo(protocolo);
        }

        async _registrarLogProtocolo({ protocolo, tipoAcao, descricao, dadosAnteriores = null, dadosNovos = null, origemTela = 'Painel', tabelaOrigem = null }) {
            const logsRepo = window.LogsRepository || window.logsRepository;
            if (!logsRepo || typeof logsRepo.registrarLog !== 'function') return;
            try {
                const protStr = String(protocolo || '').trim();
                const tab = tabelaOrigem || (protStr.toUpperCase().startsWith('PC') ? 'ordens_servico_pracas' : 'ordens_servico');
                await logsRepo.registrarLog({
                    protocolo: protStr,
                    tabelaOrigem: tab,
                    tipoAcao,
                    descricao,
                    dadosAnteriores,
                    dadosNovos,
                    origemTela
                });
            } catch (e) {
                console.warn('[ProrrogacoesService] Falha ao registrar log:', e);
            }
        }

        formatarRotuloAlvoReavaliacao(ref) {
            if (!ref || typeof ref !== 'object') return 'Item de Auditoria';
            if (ref.alvo === 'fechamento') {
                return `Fechamento #${ref.numero_fechamento || 1} (Desconsiderado)`;
            }
            if (ref.alvo === 'sessao') {
                return `Sessão #${ref.numero_sessao || 1} (Desconsiderada)`;
            }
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

        /**
         * Valida, envia imagens para o Cloudinary (pasta sistema_os/prorrogacoes)
         * e cria o registro de solicitação no Supabase.
         */
        async criarSolicitacao({ tipo, escopo, protocolos, motivo, justificativa, diasSolicitados, arquivosImagens }, onProgress = null) {
            const listaProtocolos = (Array.isArray(protocolos) ? protocolos : [])
                .map(p => String(p || '').trim())
                .filter(Boolean);

            if (listaProtocolos.length === 0) {
                throw new Error('Selecione ao menos uma Ordem de Serviço.');
            }
            if (!motivo || !String(motivo).trim()) {
                throw new Error('Selecione o motivo da solicitação.');
            }
            if (!justificativa || String(justificativa).trim().length < 5) {
                throw new Error('Descreva a justificativa com pelo menos 5 caracteres.');
            }
            const dias = parseInt(diasSolicitados, 10);
            if (isNaN(dias) || dias < 1 || dias > 30) {
                throw new Error('Informe uma quantidade de dias entre 1 e 30.');
            }

            const arquivos = Array.isArray(arquivosImagens) ? arquivosImagens.filter(Boolean) : [];
            if (arquivos.length === 0) {
                throw new Error('Anexe pelo menos 1 imagem como prova.');
            }
            for (const arq of arquivos) {
                if (arq instanceof File && arq.type && !arq.type.startsWith('image/')) {
                    throw new Error('Apenas arquivos de imagem são permitidos como prova.');
                }
            }

            if (!this.cloudinaryService && window.CloudinaryService) {
                this.cloudinaryService = new window.CloudinaryService();
            }
            if (!this.cloudinaryService) {
                throw new Error('Serviço de upload de imagens (Cloudinary) não disponível.');
            }

            const urlsFotos = [];
            const escopoNorm = escopo === 'lote' ? 'lote' : 'individual';
            const protRef = escopoNorm === 'individual' ? listaProtocolos[0] : null;

            for (let i = 0; i < arquivos.length; i++) {
                if (typeof onProgress === 'function') {
                    onProgress(i + 1, arquivos.length);
                }
                const publicId = this.cloudinaryService.gerarNomePadraoProrrogacao(escopoNorm, protRef, motivo, i + 1);
                const url = await this.cloudinaryService.uploadImage(
                    arquivos[i],
                    'sistema_os/prorrogacoes',
                    publicId,
                    { compress: true, maxDimension: 1280, quality: 0.78 }
                );
                if (url) urlsFotos.push(url);
            }

            if (urlsFotos.length === 0) {
                throw new Error('Falha ao enviar as imagens de prova.');
            }

            const usuario = await this.getUsuarioAtual();
            const payload = {
                tipo: tipo === 'justificativa_atraso' ? 'justificativa_atraso' : 'prorrogacao',
                escopo: escopoNorm,
                protocolos: listaProtocolos,
                motivo: String(motivo).trim(),
                justificativa: String(justificativa).trim(),
                dias_solicitados: dias,
                fotos: urlsFotos,
                status: 'pendente',
                solicitante_nome: usuario.nome,
                solicitante_email: usuario.email
            };

            const criado = await this.repository.criar(payload);

            await this._registrarLogProtocolo({
                protocolo: escopoNorm === 'individual' ? listaProtocolos[0] : `LOTE (${listaProtocolos.length} OS)`,
                tipoAcao: 'SOLICITACAO_PRORROGACAO',
                descricao: `Solicitação de ${payload.tipo === 'justificativa_atraso' ? 'justificativa de atraso' : 'prorrogação'} (${payload.motivo}) +${dias}d: ${payload.justificativa}`,
                dadosNovos: { solicitacao_id: criado?.id, tipo: payload.tipo, motivo: payload.motivo, dias_solicitados: dias },
                origemTela: 'Painel'
            });

            return criado;
        }

        /**
         * Cria uma solicitação de reavaliação de fechamento desconsiderado,
         * sessão desconsiderada ou glosa (manual ou automática TR).
         * Imagens de prova são opcionais.
         */
        async criarSolicitacaoReavaliacao({ protocolo, referenciaAlvo, motivo, justificativa, arquivosImagens = [], origemTela = 'Painel' }, onProgress = null) {
            const prot = String(protocolo || '').replace(/^#/, '').trim();
            if (!prot) {
                throw new Error('Protocolo da Ordem de Serviço não informado.');
            }
            if (!referenciaAlvo || !referenciaAlvo.alvo) {
                throw new Error('Item alvo da reavaliação não especificado.');
            }
            if (!justificativa || String(justificativa).trim().length < 5) {
                throw new Error('Descreva a justificativa da reavaliação com pelo menos 5 caracteres.');
            }

            const osInfo = await this.repository.obterOSPorProtocolo(prot);
            if (osInfo && osInfo.row && osInfo.row.travada_pagamento === true) {
                throw new Error('Esta OS já está paga e travada na medição. Não é possível solicitar reavaliação.');
            }

            const arquivos = Array.isArray(arquivosImagens) ? arquivosImagens.filter(Boolean) : [];
            for (const arq of arquivos) {
                if (arq instanceof File && arq.type && !arq.type.startsWith('image/')) {
                    throw new Error('Apenas arquivos de imagem são permitidos como anexo.');
                }
            }

            const urlsFotos = [];
            if (arquivos.length > 0) {
                if (!this.cloudinaryService && window.CloudinaryService) {
                    this.cloudinaryService = new window.CloudinaryService();
                }
                if (!this.cloudinaryService) {
                    throw new Error('Serviço de upload de imagens (Cloudinary) não disponível.');
                }

                for (let i = 0; i < arquivos.length; i++) {
                    if (typeof onProgress === 'function') {
                        onProgress(i + 1, arquivos.length);
                    }
                    const publicId = typeof this.cloudinaryService.gerarNomePadraoProrrogacao === 'function'
                        ? this.cloudinaryService.gerarNomePadraoProrrogacao('individual', prot, `REAVALIACAO_${referenciaAlvo.alvo}`, i + 1)
                        : `${prot}_REAVALIACAO_${Date.now()}_${i + 1}`;
                    const url = await this.cloudinaryService.uploadImage(
                        arquivos[i],
                        'sistema_os/reavaliacoes',
                        publicId,
                        { compress: true, maxDimension: 1280, quality: 0.78 }
                    );
                    if (url) urlsFotos.push(url);
                }
            }

            const usuario = await this.getUsuarioAtual();
            const rotuloAlvo = this.formatarRotuloAlvoReavaliacao(referenciaAlvo);
            const motivoFinal = (motivo && String(motivo).trim()) ? String(motivo).trim() : rotuloAlvo;
            const justLimpa = String(justificativa).trim();

            const payload = {
                tipo: 'reavaliacao',
                escopo: 'individual',
                protocolos: [prot],
                motivo: motivoFinal,
                justificativa: justLimpa,
                dias_solicitados: 0,
                fotos: urlsFotos,
                referencia_alvo: referenciaAlvo,
                status: 'pendente',
                solicitante_nome: usuario.nome,
                solicitante_email: usuario.email
            };

            const criado = await this.repository.criar(payload);

            await this._registrarLogProtocolo({
                protocolo: prot,
                tabelaOrigem: osInfo?.tabela || null,
                tipoAcao: 'SOLICITACAO_REAVALIACAO',
                descricao: `Manutentor solicitou reavaliação de ${rotuloAlvo}. Justificativa: "${justLimpa}"${urlsFotos.length > 0 ? ` (${urlsFotos.length} foto(s) anexada(s))` : ''}`,
                dadosNovos: {
                    solicitacao_id: criado?.id,
                    referencia_alvo: referenciaAlvo,
                    justificativa: justLimpa,
                    fotos: urlsFotos
                },
                origemTela
            });

            if (window.NotificacoesService && typeof window.NotificacoesService.criarNotificacao === 'function') {
                window.NotificacoesService.criarNotificacao({
                    tipo: 'reavaliacao_solicitada',
                    titulo: `Pedido de Reavaliação — OS #${prot}`,
                    mensagem: `${usuario.nome} solicitou reavaliação de ${rotuloAlvo}. Justificativa: ${justLimpa}`,
                    severidade: 'warning',
                    destinatarioRole: 'admin',
                    protocolo: prot,
                    linkDestino: 'Auditoria.html',
                    autorNome: usuario.nome,
                    metadata: { solicitacao_id: criado?.id, referencia_alvo: referenciaAlvo }
                });
            }

            return criado;
        }

        /**
         * Aprova uma solicitação de reavaliação e reverte automaticamente o item contestado:
         * - fechamento: reconsidera o fechamento
         * - sessao: reconsidera a sessão
         * - glosa_manual: anistia a glosa mantendo o histórico riscado
         * - glosa_automatica: anistia a glosa automática TR (override + sync)
         */
        async aprovarReavaliacao(solicitacao, observacaoGestor = '') {
            if (!solicitacao || !solicitacao.id) throw new Error('Solicitação inválida.');
            const prots = Array.isArray(solicitacao.protocolos) ? solicitacao.protocolos : [];
            const prot = String(prots[0] || '').replace(/^#/, '').trim();
            if (!prot) throw new Error('Protocolo não encontrado na solicitação.');

            const ref = solicitacao.referencia_alvo || {};
            if (!ref.alvo) {
                throw new Error('Referência do item alvo não encontrada nesta solicitação.');
            }

            const osInfo = await this.repository.obterOSPorProtocolo(prot);
            if (osInfo && osInfo.row && osInfo.row.travada_pagamento === true) {
                throw new Error('Esta OS foi travada para pagamento na medição e não pode mais ser alterada.');
            }

            const usuario = await this.getUsuarioAtual();
            const obsLimpa = observacaoGestor ? String(observacaoGestor).trim() : '';
            const motivoReversao = obsLimpa
                ? `Reavaliação aprovada: ${obsLimpa}`
                : `Reavaliação aprovada por ${usuario.nome}`;
            const rotuloAlvo = this.formatarRotuloAlvoReavaliacao(ref);

            // 1. Executa a reversão automática conforme o alvo
            if (ref.alvo === 'fechamento') {
                if (!ref.fechamento_id) {
                    throw new Error('ID do fechamento não informado na solicitação.');
                }
                const chamadosService = window.osController?.service || (window.ChamadosService ? new window.ChamadosService() : null);
                if (!chamadosService || typeof chamadosService.alternarDesconsiderarFechamento !== 'function') {
                    throw new Error('Serviço de chamados indisponível para reconsiderar o fechamento.');
                }
                await chamadosService.alternarDesconsiderarFechamento(
                    ref.fechamento_id,
                    prot,
                    Number(ref.numero_fechamento) || 1,
                    false,
                    motivoReversao,
                    'Auditoria'
                );
            } else if (ref.alvo === 'sessao') {
                const chamadosService = window.osController?.service || (window.ChamadosService ? new window.ChamadosService() : null);
                if (!chamadosService || typeof chamadosService.alternarDesconsiderarSessao !== 'function') {
                    throw new Error('Serviço de chamados indisponível para reconsiderar a sessão.');
                }
                await chamadosService.alternarDesconsiderarSessao(
                    prot,
                    Number(ref.numero_sessao) || 1,
                    false,
                    motivoReversao,
                    'Auditoria'
                );
            } else if (ref.alvo === 'glosa_manual') {
                if (!osInfo || !osInfo.row) {
                    throw new Error(`OS #${prot} não encontrada no banco de dados.`);
                }
                const glosas = Array.isArray(osInfo.row.glosas) ? [...osInfo.row.glosas] : [];
                let idx = -1;
                if (ref.data_aplicacao) {
                    idx = glosas.findIndex(g => g && g.data_aplicacao === ref.data_aplicacao && (!ref.nome || (g.nome || g.regra) === ref.nome));
                }
                if (idx < 0 && typeof ref.glosa_index === 'number' && glosas[ref.glosa_index]) {
                    idx = ref.glosa_index;
                }
                if (idx < 0 && ref.nome) {
                    idx = glosas.findIndex(g => g && !g.anistiado && (g.nome || g.regra) === ref.nome);
                }
                if (idx < 0) {
                    throw new Error('A glosa referenciada não foi encontrada na OS (pode já ter sido removida).');
                }
                glosas[idx] = {
                    ...glosas[idx],
                    anistiado: true,
                    justificativa_anistia: motivoReversao,
                    data_anistia: new Date().toISOString()
                };
                await this.repository.atualizarGlosasOS(osInfo.tabela, osInfo.row.id, glosas);
                window.dispatchEvent(new CustomEvent('glosa-anistia-atualizada', { detail: { protocolo: prot, glosaIndex: idx, anistiar: true } }));
            } else if (ref.alvo === 'glosa_automatica') {
                const regraId = ref.regra_id;
                if (!regraId) {
                    throw new Error('Regra da glosa automática não informada na solicitação.');
                }
                const medService = window.medicaoController?.medicaoService || window.osController?.medicaoService || (window.MedicaoService ? new window.MedicaoService() : null);
                if (medService && typeof medService.salvarOverrideOS === 'function') {
                    medService.salvarOverrideOS(prot, regraId, false, motivoReversao);
                }
                // Sincroniza também em os.glosas se houver entrada persistida com o mesmo regraId
                if (osInfo && osInfo.row && Array.isArray(osInfo.row.glosas) && osInfo.row.glosas.length > 0) {
                    const glosas = [...osInfo.row.glosas];
                    const gIdx = glosas.findIndex(g => g && (g.id === regraId || g.regraId === regraId));
                    if (gIdx >= 0) {
                        glosas[gIdx] = {
                            ...glosas[gIdx],
                            anistiado: true,
                            justificativa_anistia: motivoReversao,
                            data_anistia: new Date().toISOString()
                        };
                        await this.repository.atualizarGlosasOS(osInfo.tabela, osInfo.row.id, glosas);
                    }
                }
                window.dispatchEvent(new CustomEvent('glosa-anistia-atualizada', { detail: { protocolo: prot, regraId, anistiar: true } }));
            } else {
                throw new Error(`Tipo de alvo de reavaliação não suportado: ${ref.alvo}`);
            }

            // 1.5 Reseta o status da auditoria da OS para 'Pendente' para revalidação na Tabela de Auditoria de OS
            const statusAudAtual = String(osInfo?.row?.status_auditoria || '').trim().toLowerCase();
            let auditoriaResetada = false;
            if (statusAudAtual !== 'pendente') {
                const chamadosServiceAud = window.osController?.service || (window.ChamadosService ? new window.ChamadosService() : null);
                if (chamadosServiceAud && typeof chamadosServiceAud.changeAuditoriaStatus === 'function') {
                    const resAudit = await chamadosServiceAud.changeAuditoriaStatus(prot, 'Pendente');
                    if (resAudit) {
                        auditoriaResetada = true;
                    }
                }
                if (!auditoriaResetada && osInfo && osInfo.tabela && osInfo.row && osInfo.row.id && typeof this.repository.resetarStatusAuditoriaOS === 'function') {
                    await this.repository.resetarStatusAuditoriaOS(osInfo.tabela, osInfo.row.id);
                    auditoriaResetada = true;
                }
            }

            // 2. Marca a solicitação como aprovada
            const atualizada = await this.repository.decidir(solicitacao.id, {
                status: 'aprovada',
                aprovadorNome: usuario.nome,
                aprovadorEmail: usuario.email,
                observacaoGestor: obsLimpa || null,
                diasAprovados: 0
            });

            // 3. Registra log no protocolo
            await this._registrarLogProtocolo({
                protocolo: prot,
                tabelaOrigem: osInfo?.tabela || null,
                tipoAcao: 'REAVALIACAO_APROVADA',
                descricao: `Reavaliação aprovada para ${rotuloAlvo} (reversão aplicada automaticamente${auditoriaResetada ? '; status da auditoria resetado para Pendente' : ''}).${obsLimpa ? ` Obs. Gestor: "${obsLimpa}"` : ''}`,
                dadosNovos: {
                    solicitacao_id: solicitacao.id,
                    referencia_alvo: ref,
                    observacao_gestor: obsLimpa || null,
                    status_auditoria_resetado: auditoriaResetada
                },
                origemTela: 'Auditoria'
            });

            // 4. Notifica o manutentor
            if (window.NotificacoesService && typeof window.NotificacoesService.criarNotificacao === 'function') {
                const obsExtra = obsLimpa ? ` Obs: ${obsLimpa}` : '';
                window.NotificacoesService.criarNotificacao({
                    tipo: 'reavaliacao_aprovada',
                    titulo: `Reavaliação aprovada — OS #${prot}`,
                    mensagem: `Seu pedido de reavaliação (${rotuloAlvo}) foi aprovado e revertido automaticamente.${obsExtra}`,
                    severidade: 'success',
                    destinatarioRole: 'manutentor',
                    protocolo: prot,
                    linkDestino: 'Painel-Manutentor.html?prorrogacaoTab=aprovadas',
                    autorNome: usuario.nome,
                    metadata: { solicitacao_id: solicitacao.id, referencia_alvo: ref }
                });
            }

            return atualizada;
        }

        async aprovarSolicitacao(solicitacao, observacaoGestor = '', diasAprovados = null) {
            if (!solicitacao || !solicitacao.id) throw new Error('Solicitação inválida.');
            const usuario = await this.getUsuarioAtual();
            const solicitado = Math.max(1, parseInt(solicitacao.dias_solicitados, 10) || 1);
            const dias = diasAprovados !== null && diasAprovados !== undefined
                ? parseInt(diasAprovados, 10)
                : solicitado;

            if (isNaN(dias) || dias < 1 || dias > solicitado) {
                throw new Error(`Informe entre 1 e ${solicitado} dia(s) para aprovação.`);
            }

            const obsFinal = dias < solicitado
                ? `[Aprovação parcial: ${dias} de ${solicitado}d] ${observacaoGestor ? String(observacaoGestor).trim() : ''}`.trim()
                : (observacaoGestor ? String(observacaoGestor).trim() : null);

            const atualizada = await this.repository.decidir(solicitacao.id, {
                status: 'aprovada',
                aprovadorNome: usuario.nome,
                aprovadorEmail: usuario.email,
                observacaoGestor: obsFinal,
                diasAprovados: dias
            });

            await this.repository.aplicarDiasProrrogadosNasOS(
                solicitacao.protocolos || [],
                dias
            );

            if (window.NotificacoesService && typeof window.NotificacoesService.criarNotificacao === 'function') {
                const prots = Array.isArray(solicitacao.protocolos) ? solicitacao.protocolos : [];
                const isLote = solicitacao.escopo === 'lote' || prots.length > 1;
                const escopoTxt = isLote ? `Lote de ${prots.length} OS` : `OS #${prots[0] || '-'}`;
                const parcial = dias < solicitado;
                const obsExtra = observacaoGestor ? ` Obs: ${String(observacaoGestor).trim()}` : '';

                window.NotificacoesService.criarNotificacao({
                    tipo: parcial ? 'prorrogacao_parcial' : 'prorrogacao_aprovada',
                    titulo: parcial
                        ? `Prorrogação parcial (+${dias} de ${solicitado}d) — ${escopoTxt}`
                        : `Prorrogação aprovada (+${dias}d) — ${escopoTxt}`,
                    mensagem: parcial
                        ? `Seu pedido (${solicitacao.motivo}) para ${escopoTxt} foi aprovado parcialmente: ${dias} de ${solicitado} dia(s).${obsExtra}`
                        : `Seu pedido (${solicitacao.motivo}) para ${escopoTxt} foi aprovado (+${dias} dia(s)).${obsExtra}`,
                    severidade: parcial ? 'warning' : 'success',
                    destinatarioRole: 'manutentor',
                    protocolo: !isLote && prots[0] ? prots[0] : null,
                    linkDestino: 'Painel-Manutentor.html?prorrogacaoTab=aprovadas',
                    autorNome: usuario.nome,
                    metadata: { solicitacao_id: solicitacao.id, escopo: solicitacao.escopo, dias_solicitados: solicitado, dias_aprovados: dias }
                });
            }

            return atualizada;
        }

        async rejeitarSolicitacao(solicitacao, observacaoGestor = '') {
            if (!solicitacao || !solicitacao.id) throw new Error('Solicitação inválida.');
            if (!observacaoGestor || String(observacaoGestor).trim().length < 3) {
                throw new Error('Informe o motivo da rejeição para registro.');
            }
            const usuario = await this.getUsuarioAtual();
            const obsLimpa = String(observacaoGestor).trim();

            const atualizada = await this.repository.decidir(solicitacao.id, {
                status: 'rejeitada',
                aprovadorNome: usuario.nome,
                aprovadorEmail: usuario.email,
                observacaoGestor: obsLimpa,
                diasAprovados: 0
            });

            const prots = Array.isArray(solicitacao.protocolos) ? solicitacao.protocolos : [];
            const isReavaliacao = solicitacao.tipo === 'reavaliacao';

            if (isReavaliacao) {
                const prot = prots[0] || '';
                const rotuloAlvo = this.formatarRotuloAlvoReavaliacao(solicitacao.referencia_alvo);
                await this._registrarLogProtocolo({
                    protocolo: prot,
                    tipoAcao: 'REAVALIACAO_REJEITADA',
                    descricao: `Pedido de reavaliação rejeitado para ${rotuloAlvo}. Motivo do gestor: "${obsLimpa}"`,
                    dadosNovos: {
                        solicitacao_id: solicitacao.id,
                        referencia_alvo: solicitacao.referencia_alvo || null,
                        observacao_gestor: obsLimpa
                    },
                    origemTela: 'Auditoria'
                });

                if (window.NotificacoesService && typeof window.NotificacoesService.criarNotificacao === 'function') {
                    window.NotificacoesService.criarNotificacao({
                        tipo: 'reavaliacao_rejeitada',
                        titulo: `Reavaliação rejeitada — OS #${prot || '-'}`,
                        mensagem: `Seu pedido de reavaliação (${rotuloAlvo}) foi rejeitado. Motivo: ${obsLimpa}`,
                        severidade: 'error',
                        destinatarioRole: 'manutentor',
                        protocolo: prot || null,
                        linkDestino: 'Painel-Manutentor.html?prorrogacaoTab=rejeitadas',
                        autorNome: usuario.nome,
                        metadata: { solicitacao_id: solicitacao.id, referencia_alvo: solicitacao.referencia_alvo || null }
                    });
                }
            } else if (window.NotificacoesService && typeof window.NotificacoesService.criarNotificacao === 'function') {
                const isLote = solicitacao.escopo === 'lote' || prots.length > 1;
                const escopoTxt = isLote ? `Lote de ${prots.length} OS` : `OS #${prots[0] || '-'}`;

                window.NotificacoesService.criarNotificacao({
                    tipo: 'prorrogacao_rejeitada',
                    titulo: `Prorrogação rejeitada — ${escopoTxt}`,
                    mensagem: `Seu pedido (${solicitacao.motivo}) para ${escopoTxt} foi rejeitado. Motivo: ${obsLimpa}`,
                    severidade: 'error',
                    destinatarioRole: 'manutentor',
                    protocolo: !isLote && prots[0] ? prots[0] : null,
                    linkDestino: 'Painel-Manutentor.html?prorrogacaoTab=rejeitadas',
                    autorNome: usuario.nome,
                    metadata: { solicitacao_id: solicitacao.id, escopo: solicitacao.escopo }
                });
            }

            return atualizada;
        }
    }

    window.ProrrogacoesService = ProrrogacoesService;
    window.prorrogacoesService = new ProrrogacoesService();
})();
