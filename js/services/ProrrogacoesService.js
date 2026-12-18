(function() {
    if (window.ProrrogacoesService) return;

    class ProrrogacoesService {
        constructor(repository, cloudinaryService) {
            this.repository = repository || window.prorrogacoesRepository || new window.ProrrogacoesRepository();
            this.cloudinaryService = cloudinaryService || (window.CloudinaryService ? new window.CloudinaryService() : null);
        }

        getUsuarioAtual() {
            let nome = localStorage.getItem('user_name') || localStorage.getItem('operador_nome') || '';
            let email = localStorage.getItem('user_email') || '';
            try {
                const rawUser = localStorage.getItem('supabase_user') || localStorage.getItem('user_data');
                if (rawUser) {
                    const parsed = JSON.parse(rawUser);
                    nome = nome || parsed.nome || parsed.name || parsed.full_name || parsed.email || '';
                    email = email || parsed.email || '';
                }
            } catch (e) {}
            return { nome: nome || 'Usuário', email: email || '' };
        }

        async listarPendentes() {
            return await this.repository.listarPendentes();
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

            const usuario = this.getUsuarioAtual();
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
            const usuario = this.getUsuarioAtual();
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
                observacaoGestor: obsFinal
            });

            await this.repository.aplicarDiasProrrogadosNasOS(
                solicitacao.protocolos || [],
                dias
            );

            return atualizada;
        }

        async rejeitarSolicitacao(solicitacao, observacaoGestor = '') {
            if (!solicitacao || !solicitacao.id) throw new Error('Solicitação inválida.');
            if (!observacaoGestor || String(observacaoGestor).trim().length < 3) {
                throw new Error('Informe o motivo da rejeição para registro.');
            }
            const usuario = this.getUsuarioAtual();

            return await this.repository.decidir(solicitacao.id, {
                status: 'rejeitada',
                aprovadorNome: usuario.nome,
                aprovadorEmail: usuario.email,
                observacaoGestor: String(observacaoGestor).trim()
            });
        }
    }

    window.ProrrogacoesService = ProrrogacoesService;
    window.prorrogacoesService = new ProrrogacoesService();
})();
