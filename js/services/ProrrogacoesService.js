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

        async listarPendentes() {
            return await this.repository.listarPendentes();
        }

        async listarTodas({ limite = 100 } = {}) {
            return await this.repository.listarTodas({ limite });
        }

        async listarPorProtocolo(protocolo) {
            return await this.repository.listarPorProtocolo(protocolo);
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

            if (window.logsRepository && typeof window.logsRepository.registrarLog === 'function') {
                try {
                    await window.logsRepository.registrarLog({
                        protocolo: escopoNorm === 'individual' ? listaProtocolos[0] : `LOTE (${listaProtocolos.length} OS)`,
                        acao: 'SOLICITACAO_PRORROGACAO',
                        detalhes: `${payload.tipo} (${payload.motivo}) +${dias}d`,
                        usuario: usuario.nome
                    });
                } catch (e) {}
            }

            return criado;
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

            if (window.NotificacoesService && typeof window.NotificacoesService.criarNotificacao === 'function') {
                const prots = Array.isArray(solicitacao.protocolos) ? solicitacao.protocolos : [];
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
