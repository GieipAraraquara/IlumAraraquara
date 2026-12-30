/**
 * OfflineSyncService.js
 * Gerenciador de Armazenamento Offline (IndexedDB / LocalStorage) e Motor de Sincronização Automática
 */
class OfflineSyncService {
  constructor() {
    this.dbName = 'SistemaOS_PWA_DB';
    this.dbVersion = 2;
    this.db = null;
    this.isSyncing = false;
    this.onQueueChangeCallbacks = [];

    console.log('🚀 [OfflineSyncService] Inicializando serviço de sincronização offline...');

    this.initDB();
    this.initAutoSync();

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.notifyQueueChange());
    } else {
      setTimeout(() => this.notifyQueueChange(), 100);
    }
  }

  // Inicializa o banco de dados IndexedDB
  async initDB() {
    if (this.db) return this.db;

    return new Promise((resolve) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        console.log('📦 [IndexedDB] Criando ou atualizando schema do banco offline...');
        
        if (!db.objectStoreNames.contains('pending_queue')) {
          const queueStore = db.createObjectStore('pending_queue', { keyPath: 'id', autoIncrement: true });
          queueStore.createIndex('timestamp', 'timestamp', { unique: false });
          queueStore.createIndex('protocolo', 'protocolo', { unique: false });
          queueStore.createIndex('tipo', 'tipo', { unique: false });
        }

        if (!db.objectStoreNames.contains('os_cache')) {
          db.createObjectStore('os_cache', { keyPath: 'protocolo' });
        }

        if (!db.objectStoreNames.contains('form_drafts')) {
          db.createObjectStore('form_drafts', { keyPath: 'id' });
        }
      };

      request.onsuccess = (event) => {
        this.db = event.target.result;
        console.log('📦 [IndexedDB] Banco de dados offline pronto e conectado!');
        this.notifyQueueChange();
        resolve(this.db);
      };

      request.onerror = (event) => {
        console.warn('⚠️ [IndexedDB] Erro ao abrir IndexedDB, usando fallback LocalStorage:', event.target.error);
        this.notifyQueueChange();
        resolve(null);
      };
    });
  }

  // -------------------------------------------------------------------------
  // GERENCIAMENTO DE RASCUNHOS DE FORMULÁRIO (FORM DRAFTS)
  // -------------------------------------------------------------------------
  async saveDraft(id, data) {
    if (!id || !data) return;
    await this.initDB();
    const item = { id: id, data: data, updatedAt: new Date().toISOString() };

    if (this.db) {
      try {
        await new Promise((resolve, reject) => {
          const tx = this.db.transaction('form_drafts', 'readwrite');
          const store = tx.objectStore('form_drafts');
          const req = store.put(item);
          req.onsuccess = () => resolve();
          req.onerror = (e) => reject(e.target.error);
        });
        return;
      } catch(e) {
        console.warn('⚠️ Erro ao salvar rascunho no IndexedDB, tentando LocalStorage:', e);
      }
    }

    try {
      localStorage.setItem('form_draft_' + id, JSON.stringify(item));
    } catch(e) {
      console.warn('⚠️ Falha ao salvar rascunho no LocalStorage:', e);
    }
  }

  async getDraft(id) {
    if (!id) return null;
    await this.initDB();

    if (this.db) {
      try {
        const result = await new Promise((resolve) => {
          const tx = this.db.transaction('form_drafts', 'readonly');
          const store = tx.objectStore('form_drafts');
          const req = store.get(id);
          req.onsuccess = () => resolve(req.result ? req.result.data : null);
          req.onerror = () => resolve(null);
        });
        if (result) return result;
      } catch(e) {}
    }

    try {
      const stored = localStorage.getItem('form_draft_' + id);
      if (stored) {
        const parsed = JSON.parse(stored);
        return parsed ? parsed.data : null;
      }
    } catch(e) {}

    return null;
  }

  async clearDraft(id) {
    if (!id) return;
    await this.initDB();

    if (this.db) {
      try {
        const tx = this.db.transaction('form_drafts', 'readwrite');
        const store = tx.objectStore('form_drafts');
        store.delete(id);
      } catch(e) {}
    }

    try {
      localStorage.removeItem('form_draft_' + id);
    } catch(e) {}
  }

  // -------------------------------------------------------------------------
  // CACHE DE ORDENS DE SERVIÇO (PARA CONSULTA OFFLINE)
  // -------------------------------------------------------------------------
  async cacheOSRecord(protocolo, data) {
    if (!protocolo || !data) return;
    const cleanProt = String(protocolo).trim().toUpperCase();

    try {
      if (this.db) {
        const tx = this.db.transaction('os_cache', 'readwrite');
        const store = tx.objectStore('os_cache');
        store.put({ protocolo: cleanProt, data: data, cachedAt: new Date().toISOString() });
      }
    } catch(e) {
      console.warn('⚠️ Fallback localStorage para cache da OS:', e);
    }

    try {
      localStorage.setItem('os_cache_' + cleanProt, JSON.stringify(data));
    } catch(e) {}
  }

  async getCachedOSRecord(protocolo) {
    if (!protocolo) return null;
    const cleanProt = String(protocolo).trim().toUpperCase();

    if (this.db) {
      try {
        const result = await new Promise((resolve) => {
          const tx = this.db.transaction('os_cache', 'readonly');
          const store = tx.objectStore('os_cache');
          const req = store.get(cleanProt);
          req.onsuccess = () => resolve(req.result ? req.result.data : null);
          req.onerror = () => resolve(null);
        });
        if (result) return result;
      } catch(e) {}
    }

    try {
      const stored = localStorage.getItem('os_cache_' + cleanProt);
      if (stored) return JSON.parse(stored);
    } catch(e) {}

    return null;
  }

  // -------------------------------------------------------------------------
  // FILA DE ENVIOS PENDENTES (SALVAMENTO OFFLINE)
  // -------------------------------------------------------------------------
  async savePendingSubmission(tipo, protocolo, payload) {
    const item = {
      tipo: tipo, // 'viaria' | 'praca'
      protocolo: String(protocolo).trim().toUpperCase(),
      payload: payload,
      timestamp: new Date().toISOString(),
      retries: 0
    };

    console.group(`📱 [OfflineSync] Nova OS salva offline: ${item.protocolo}`);
    console.log('Tipo:', item.tipo);
    console.log('Protocolo:', item.protocolo);
    console.log('Payload:', item.payload);
    console.groupEnd();

    let savedInDB = false;
    if (this.db) {
      try {
        await new Promise((resolve, reject) => {
          const tx = this.db.transaction('pending_queue', 'readwrite');
          const store = tx.objectStore('pending_queue');
          const req = store.add(item);
          req.onsuccess = () => resolve();
          req.onerror = (e) => reject(e.target.error);
        });
        savedInDB = true;
        console.log('✅ [OfflineSync] Item adicionado com sucesso à tabela pending_queue do IndexedDB.');
      } catch(e) {
        console.warn('⚠️ Erro ao salvar no IndexedDB queue, recorrendo ao LocalStorage:', e);
      }
    }

    if (!savedInDB) {
      try {
        let queue = JSON.parse(localStorage.getItem('os_pending_queue') || '[]');
        item.id = Date.now();
        queue.push(item);
        localStorage.setItem('os_pending_queue', JSON.stringify(queue));
        console.log('✅ [OfflineSync] Item adicionado com sucesso ao LocalStorage.');
      } catch(e) {
        console.error('❌ Falha crítica ao salvar pendência no LocalStorage:', e);
      }
    }

    this.notifyQueueChange();
    return item;
  }

  async getPendingSubmissions() {
    let items = [];

    if (this.db) {
      try {
        items = await new Promise((resolve) => {
          const tx = this.db.transaction('pending_queue', 'readonly');
          const store = tx.objectStore('pending_queue');
          const req = store.getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => resolve([]);
        });
      } catch(e) {}
    }

    if (!items || items.length === 0) {
      try {
        items = JSON.parse(localStorage.getItem('os_pending_queue') || '[]');
      } catch(e) { items = []; }
    }

    return items;
  }

  async removePendingSubmission(id) {
    console.log(`🗑️ [OfflineSync] Removendo item sincronizado ID ${id} da fila offline...`);
    if (this.db && id) {
      try {
        const tx = this.db.transaction('pending_queue', 'readwrite');
        const store = tx.objectStore('pending_queue');
        store.delete(id);
      } catch(e) {}
    }

    try {
      let queue = JSON.parse(localStorage.getItem('os_pending_queue') || '[]');
      queue = queue.filter(item => item.id !== id);
      localStorage.setItem('os_pending_queue', JSON.stringify(queue));
    } catch(e) {}

    this.notifyQueueChange();
  }

  // -------------------------------------------------------------------------
  // MOTOR DE SINCRONIZAÇÃO AUTOMÁTICA
  // -------------------------------------------------------------------------
  initAutoSync() {
    window.addEventListener('online', () => {
      console.log('🌐 [OfflineSync EVENT] Conexão com a internet RESTAURADA! Disparando syncQueue()...');
      this.notifyQueueChange();
      this.syncQueue();
    });

    window.addEventListener('offline', () => {
      console.log('📡 [OfflineSync EVENT] Dispositivo desconectado (OFFLINE).');
      this.notifyQueueChange();
    });

    // Verificação periódica a cada 15 segundos
    setInterval(() => {
      if (navigator.onLine && !this.isSyncing) {
        console.log('⏱️ [OfflineSync Periodic Check] Conexão ativa, verificando se há itens pendentes...');
        this.syncQueue();
      } else if (!navigator.onLine) {
        this.notifyQueueChange();
      }
    }, 15000);
  }

  async syncQueue() {
    console.log(`🔍 [OfflineSync] Running syncQueue()... Navigator.onLine=${navigator.onLine}, isSyncing=${this.isSyncing}`);

    if (!navigator.onLine) {
      console.log('📡 [OfflineSync] Sincronização ignorada: dispositivo está offline.');
      return;
    }
    if (this.isSyncing) {
      console.log('⏳ [OfflineSync] Sincronização ignorada: já existe uma sincronização em andamento.');
      return;
    }

    const items = await this.getPendingSubmissions();
    console.log(`📋 [OfflineSync] Total de itens pendentes na fila: ${items ? items.length : 0}`);

    if (!items || items.length === 0) {
      this.notifyQueueChange();
      return;
    }

    this.isSyncing = true;
    console.group(`🔄 [AutoSync ENGINE] Iniciando sincronização de ${items.length} item(ns) pendente(s)`);
    this.updateSyncUIState(true, `Sincronizando ${items.length} OS(s) com o servidor...`);

    let syncSucessos = 0;

    for (const item of items) {
      console.group(`📌 Processando Item ID: ${item.id} | Protocolo: ${item.protocolo} | Tipo: ${item.tipo}`);
      try {
        const result = await this.processSingleQueueItem(item);
        if (result.success) {
          await this.removePendingSubmission(item.id);
          syncSucessos++;
          console.log(`✅ [AutoSync SUCCESS] Protocolo ${item.protocolo} enviado e removido da fila com sucesso!`);
        } else {
          console.error(`❌ [AutoSync ERROR] Falha ao enviar protocolo ${item.protocolo}:`, result.error);
        }
      } catch(err) {
        console.error(`💥 [AutoSync EXCEPTION] Erro inesperado ao sincronizar protocolo ${item.protocolo}:`, err);
      }
      console.groupEnd();
    }

    console.groupEnd();
    this.isSyncing = false;
    this.notifyQueueChange();

    if (syncSucessos > 0) {
      this.exibirNotificacaoToast(`⚡ Sincronização Concluída: ${syncSucessos} Ordem(ns) de Serviço enviada(s) com sucesso ao servidor!`);
    }

    this.updateSyncUIState(false);
  }

  async processSingleQueueItem(item) {
    // Garante que pega a instância correta do Supabase Client
    const supabaseClient = window.supabaseClient || (window.obterSupabaseClient ? window.obterSupabaseClient() : null);
    const cloudinary = window.cloudinaryService || window.CloudinaryService;

    console.log('⚡ [ProcessItem] Objeto SupabaseClient disponível?', !!supabaseClient);
    console.log('☁️ [ProcessItem] Objeto CloudinaryService disponível?', !!cloudinary);

    if (!supabaseClient) {
      console.error('❌ [ProcessItem Error] Supabase client não encontrado na window.supabaseClient ou obterSupabaseClient()');
      return { success: false, error: 'Supabase client indisponível' };
    }

    const payload = JSON.parse(JSON.stringify(item.payload)); // Cópia segura

    if (item.tipo === 'viaria') {
      console.log(`💡 [ProcessItem Viária] Preparando fotos e dados para o protocolo ${item.protocolo}...`);

      if (Array.isArray(payload.pontos)) {
        for (let i = 0; i < payload.pontos.length; i++) {
          const pt = payload.pontos[i];
          if (pt.evidencias) {
            for (const estagio in pt.evidencias) {
              const fotoRaw = pt.evidencias[estagio];
              if (fotoRaw && (fotoRaw.startsWith('data:image/') || fotoRaw.startsWith('blob:'))) {
                if (cloudinary) {
                  console.log(`☁️ [ProcessItem Cloudinary] Subindo imagem Base64 do Ponto #${i+1} (${estagio}) para protocolo ${item.protocolo}...`);
                  try {
                    const nomeFoto = cloudinary.gerarNomePadraoFoto(item.protocolo, pt.plaqueta || `PONTO_${i+1}`, estagio);
                    const cdnUrl = await cloudinary.uploadImage(fotoRaw, 'viaria_fotos', nomeFoto);
                    pt.evidencias[estagio] = cdnUrl;
                    console.log(`✅ [ProcessItem Cloudinary] URL gerada: ${cdnUrl}`);
                  } catch(e) {
                    console.warn(`⚠️ Erro ao subir foto do Ponto ${i+1} (${estagio}) para o Cloudinary:`, e);
                  }
                }
              }
            }
          }
        }
      }

      console.log(`🚀 [ProcessItem Supabase] Enviando update para ordens_servico...`, payload);
      const fechExplicitViaria = payload._fechamento || null;
      let payloadAtualViaria = { ...payload };
      delete payloadAtualViaria._fechamento;
      delete payloadAtualViaria.operador_finalizacao;
      delete payloadAtualViaria.materiais;
      delete payloadAtualViaria.pontos_final;
      delete payloadAtualViaria.texto_auditoria_ocr;
      delete payloadAtualViaria.anexo_plaqueta_divergente;
      let updateRes = await supabaseClient.from('ordens_servico').update(payloadAtualViaria).eq('protocolo', item.protocolo);

      while (updateRes.error && updateRes.error.message && updateRes.error.message.includes("Could not find the")) {
        const match = updateRes.error.message.match(/Could not find the ['"]([^'"]+)['"] column/i);
        if (match && match[1]) {
          const colAusente = match[1];
          console.warn(`⚠️ [OfflineSync Viária] Coluna '${colAusente}' não existe na tabela 'ordens_servico'. Removendo do payload e tentando novamente...`);
          delete payloadAtualViaria[colAusente];
          updateRes = await supabaseClient.from('ordens_servico').update(payloadAtualViaria).eq('protocolo', item.protocolo);
        } else {
          break;
        }
      }

      console.log('📊 [ProcessItem Supabase Response]:', updateRes);

      if (updateRes.error) {
        if (updateRes.error.message && updateRes.error.message.includes('BLOQUEIO_IRREVERSIVEL')) {
          return { success: false, travada: true, error: updateRes.error.message };
        }
        console.warn('⚠️ Falha no update em ordens_servico, tentando tabela fallback chamados...', updateRes.error);
        let fallbackRes = await supabaseClient.from('chamados').update(payloadAtualViaria).eq('protocolo', item.protocolo);
        console.log('📊 [ProcessItem Chamados Fallback Response]:', fallbackRes);
        if (fallbackRes.error) return { success: false, error: fallbackRes.error.message };
      }

      // Sincroniza fechamento na tabela fechamentos_os (fonte única de encerramento)
      await this._syncFechamentoOffline(supabaseClient, item.protocolo, payload, fechExplicitViaria);

      if (window.LogsRepository) {
        window.LogsRepository.registrarLog({
          protocolo: item.protocolo,
          tabelaOrigem: 'ordens_servico',
          tipoAcao: 'FINALIZACAO',
          descricao: 'Ordem de Serviço finalizada com evidências (Sincronizado)',
          dadosNovos: payloadAtualViaria,
          origemTela: 'OfflineSync'
        });
      }

      return { success: true };

    } else if (item.tipo === 'praca') {
      console.log(`🌳 [ProcessItem Praça] Enviando atualização de Praça para protocolo ${item.protocolo}...`);

      if (payload.foto_entrada && (payload.foto_entrada.startsWith('data:image/') || payload.foto_entrada.startsWith('blob:'))) {
        if (cloudinary) {
          try {
            console.log(`☁️ [ProcessItem Cloudinary] Subindo Foto de Entrada da Praça ${item.protocolo}...`);
            const nomeFotoPraca = cloudinary.gerarNomePadraoFoto(item.protocolo, 'PRACA', 'FOTO_ENTRADA');
            const cdnUrl = await cloudinary.uploadImage(payload.foto_entrada, 'praca_fotos', nomeFotoPraca);
            payload.foto_entrada = cdnUrl;
            if (payload.evidencias) payload.evidencias['Foto de Entrada'] = cdnUrl;
            console.log(`✅ [ProcessItem Cloudinary Praça] URL: ${cdnUrl}`);
          } catch(e) {
            console.warn('⚠️ Erro Cloudinary Praça:', e);
          }
        }
      }

      // BLINDAGEM DE SINCRONIZAÇÃO: Nunca permitir que a fila offline sobrescreva ou zere
      // um histórico de sessões já existente no banco de dados se o payload vier com menos sessões ou vazio.
      try {
        const { data: dbPracaRow } = await supabaseClient
          .from('ordens_servico_pracas')
          .select('historico_sessoes, tempo_total_minutos')
          .eq('protocolo', item.protocolo)
          .maybeSingle();

        if (dbPracaRow && dbPracaRow.historico_sessoes) {
          let dbSessoes = [];
          try {
            dbSessoes = typeof dbPracaRow.historico_sessoes === 'string'
              ? JSON.parse(dbPracaRow.historico_sessoes)
              : (Array.isArray(dbPracaRow.historico_sessoes) ? dbPracaRow.historico_sessoes : []);
          } catch(e) { dbSessoes = []; }

          if (Array.isArray(dbSessoes) && dbSessoes.length > 0) {
            let payloadSessoes = [];
            if (payload.historico_sessoes) {
              try {
                payloadSessoes = typeof payload.historico_sessoes === 'string'
                  ? JSON.parse(payload.historico_sessoes)
                  : (Array.isArray(payload.historico_sessoes) ? payload.historico_sessoes : []);
              } catch(e) { payloadSessoes = []; }
            }

            if (!Array.isArray(payloadSessoes) || payloadSessoes.length === 0) {
              console.warn(`🛡️ [OfflineSync Praça] Payload offline de ${item.protocolo} veio sem histórico. Preservando ${dbSessoes.length} sessões do banco!`);
              payload.historico_sessoes = dbSessoes;
              payload.tempo_total_minutos = dbPracaRow.tempo_total_minutos || 0;
            } else if (dbSessoes.length > payloadSessoes.length) {
              console.warn(`🛡️ [OfflineSync Praça] Banco possui mais sessões (${dbSessoes.length}) que o payload (${payloadSessoes.length}). Mesclando histórico...`);
              const maxNumDb = dbSessoes.reduce((m, s) => Math.max(m, s.numero || 0), 0);
              const novasOffline = payloadSessoes.filter(s => !s.numero || s.numero > maxNumDb);
              payload.historico_sessoes = dbSessoes.concat(novasOffline);
              payload.tempo_total_minutos = payload.historico_sessoes.reduce((acc, s) => acc + (s.duracao_minutos || 0), 0);
            }
          }
        }
      } catch (errSyncCheck) {
        console.warn('⚠️ [OfflineSync Praça] Falha ao verificar integridade de sessões prévias:', errSyncCheck);
      }

      const fechExplicitPraca = payload._fechamento || null;
      let payloadAtual = { ...payload };
      if (payloadAtual.evidencias) delete payloadAtual.evidencias;
      delete payloadAtual._fechamento;
      delete payloadAtual.materiais;
      delete payloadAtual.observacao_final;
      delete payloadAtual.operador_finalizacao;

      let updateRes = await supabaseClient.from('ordens_servico_pracas').update(payloadAtual).eq('protocolo', item.protocolo);

      while (updateRes.error && updateRes.error.message && updateRes.error.message.includes("Could not find the")) {
        const match = updateRes.error.message.match(/Could not find the ['"]([^'"]+)['"] column/i);
        if (match && match[1]) {
          const colAusente = match[1];
          console.warn(`⚠️ [OfflineSync Praça] Coluna '${colAusente}' não existe na tabela 'ordens_servico_pracas'. Removendo do payload e tentando novamente...`);
          delete payloadAtual[colAusente];
          updateRes = await supabaseClient.from('ordens_servico_pracas').update(payloadAtual).eq('protocolo', item.protocolo);
        } else {
          break;
        }
      }

      console.log('📊 [ProcessItem Supabase Praça Response]:', updateRes);

      if (updateRes.error) {
        return {
          success: false,
          travada: Boolean(updateRes.error.message && updateRes.error.message.includes('BLOQUEIO_IRREVERSIVEL')),
          error: updateRes.error.message
        };
      }

      if (fechExplicitPraca || payload.status === 'Concluída') {
        await this._syncFechamentoOffline(supabaseClient, item.protocolo, payload, fechExplicitPraca);
      }

      if (window.LogsRepository) {
        window.LogsRepository.registrarLog({
          protocolo: item.protocolo,
          tabelaOrigem: 'ordens_servico_pracas',
          tipoAcao: 'FINALIZACAO',
          descricao: 'Manutenção em Praça concluída com evidências (Sincronizado)',
          dadosNovos: payloadAtual,
          origemTela: 'OfflineSync'
        });
      }

      return { success: true };

    } else if (item.tipo === 'abertura_viaria') {
      console.log(`➕ [ProcessItem Abertura Viária] Cadastrando novo chamado ${item.protocolo} no Supabase...`);
      const fechExplicitAbertura = payload._fechamento || null;
      let payloadAtualAbertura = { ...payload };
      delete payloadAtualAbertura._fechamento;
      delete payloadAtualAbertura.operador_finalizacao;
      delete payloadAtualAbertura.materiais;
      delete payloadAtualAbertura.pontos_final;
      delete payloadAtualAbertura.texto_auditoria_ocr;
      delete payloadAtualAbertura.anexo_plaqueta_divergente;
      let insertRes = await supabaseClient.from('ordens_servico').insert([payloadAtualAbertura]);

      while (insertRes.error && insertRes.error.message && insertRes.error.message.includes("Could not find the")) {
        const match = insertRes.error.message.match(/Could not find the ['"]([^'"]+)['"] column/i);
        if (match && match[1]) {
          const colAusente = match[1];
          console.warn(`⚠️ [OfflineSync Abertura Viária] Coluna '${colAusente}' não existe na tabela 'ordens_servico'. Removendo do payload e tentando novamente...`);
          delete payloadAtualAbertura[colAusente];
          insertRes = await supabaseClient.from('ordens_servico').insert([payloadAtualAbertura]);
        } else {
          break;
        }
      }

      console.log('📊 [ProcessItem Abertura Viária Response]:', insertRes);
      if (insertRes.error) {
        console.warn('⚠️ Falha ao inserir em ordens_servico, tentando tabela chamados...', insertRes.error);
        let fallbackRes = await supabaseClient.from('chamados').insert([payloadAtualAbertura]);
        if (fallbackRes.error) return { success: false, error: fallbackRes.error.message };
      }

      if (fechExplicitAbertura || payload.status === 'Concluída') {
        await this._syncFechamentoOffline(supabaseClient, item.protocolo, payload, fechExplicitAbertura);
      }

      if (window.LogsRepository) {
        window.LogsRepository.registrarLog({
          protocolo: item.protocolo,
          tabelaOrigem: 'ordens_servico',
          tipoAcao: 'CRIACAO',
          descricao: 'Ordem de Serviço criada (Sincronizado)',
          dadosNovos: payloadAtualAbertura,
          origemTela: 'OfflineSync'
        });
      }

      return { success: true };

    } else if (item.tipo === 'abertura_praca') {
      console.log(`➕ [ProcessItem Abertura Praça] Cadastrando novo chamado de praça ${item.protocolo} no Supabase...`);
      let insertRes = await supabaseClient.from('ordens_servico_pracas').insert([payload]);
      console.log('📊 [ProcessItem Abertura Praça Response]:', insertRes);
      if (insertRes.error) return { success: false, error: insertRes.error.message };

      if (window.LogsRepository) {
        window.LogsRepository.registrarLog({
          protocolo: item.protocolo,
          tabelaOrigem: 'ordens_servico_pracas',
          tipoAcao: 'CRIACAO',
          descricao: 'Ordem de Serviço em praça criada (Sincronizado)',
          dadosNovos: payload,
          origemTela: 'OfflineSync'
        });
      }

      return { success: true };
    }

    return { success: false, error: 'Tipo de OS desconhecido' };
  }

  // -------------------------------------------------------------------------
  // UI & NOTIFICAÇÕES
  // -------------------------------------------------------------------------
  onQueueChange(callback) {
    if (typeof callback === 'function') {
      this.onQueueChangeCallbacks.push(callback);
    }
  }

  async notifyQueueChange() {
    const items = await this.getPendingSubmissions();
    const count = items.length;
    const isOnline = navigator.onLine;

    console.log(`📢 [OfflineSync notifyQueueChange] isOnline=${isOnline} | PendingCount=${count}`);

    this.onQueueChangeCallbacks.forEach(cb => {
      try { cb({ count, items, isOnline }); } catch(e) {}
    });

    this.renderStatusBadge(isOnline, count);
  }

  renderStatusBadge(isOnline, count) {
    if (!document.body) return;

    let badgeContainer = document.getElementById('offlineSyncBadgeContainer');
    if (!badgeContainer) {
      badgeContainer = document.createElement('div');
      badgeContainer.id = 'offlineSyncBadgeContainer';
      badgeContainer.className = 'fixed bottom-4 right-4 z-50 flex items-center gap-2 transition-all duration-300';
      document.body.appendChild(badgeContainer);
    }

    let html = '';
    if (!isOnline) {
      html = `<div class="bg-amber-600 text-white font-bold text-xs px-4 py-2.5 rounded-full shadow-2xl border border-amber-400 flex items-center gap-2.5 animate-pulse">
                <span class="w-2.5 h-2.5 rounded-full bg-amber-200"></span>
                <span>📡 Modo Offline ${count > 0 ? `(${count} OS salva/s)` : ''}</span>
              </div>`;
    } else if (count > 0) {
      html = `<button type="button" onclick="window.offlineSyncService.syncQueue()" class="bg-secondary hover:bg-secondary-container active:scale-95 text-on-secondary font-bold text-xs px-4 py-2.5 rounded-full shadow-2xl border border-secondary-fixed-dim/50 flex items-center gap-2.5 transition-all cursor-pointer">
                <span class="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-ping"></span>
                <span>🔄 Sincronizar ${count} OS pendente/s</span>
              </button>`;
    } else {
      const isFinalizarStandalone = window.location.pathname.toLowerCase().includes('finalizar.html') && (window.self === window.top);
      if (isFinalizarStandalone) {
        html = `<div class="bg-emerald-700/90 backdrop-blur-md text-white font-medium text-xs px-3.5 py-1.5 rounded-full shadow-md flex items-center gap-2">
                  <span class="w-2 h-2 rounded-full bg-emerald-300"></span>
                  <span>Online & Sincronizado</span>
                </div>`;
      } else {
        html = '';
      }
    }

    badgeContainer.innerHTML = html;
  }

  updateSyncUIState(isSyncing, message) {
    if (!document.body) return;

    let loaderEl = document.getElementById('globalSyncToast');
    if (isSyncing) {
      if (!loaderEl) {
        loaderEl = document.createElement('div');
        loaderEl.id = 'globalSyncToast';
        loaderEl.className = 'fixed top-4 right-4 z-50 bg-inverse-surface text-inverse-on-surface px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border border-outline/40 animate-bounce';
        document.body.appendChild(loaderEl);
      }
      loaderEl.innerHTML = `<span class="material-symbols-outlined animate-spin text-secondary-fixed-dim">sync</span>
                            <span class="text-xs font-bold">${message || 'Sincronizando...'}</span>`;
    } else if (loaderEl) {
      loaderEl.remove();
    }
  }

  async _syncFechamentoOffline(supabaseClient, protocolo, payloadOrig, fechExplicit) {
    try {
      const { data: existFech } = await supabaseClient
        .from('fechamentos_os')
        .select('numero_fechamento')
        .eq('protocolo', protocolo);

      const proximoNum = (existFech && existFech.length > 0)
        ? Math.max(...existFech.map(f => parseInt(f.numero_fechamento, 10) || 0)) + 1
        : 1;

      const fotosArr = (fechExplicit && Array.isArray(fechExplicit.fotos))
        ? fechExplicit.fotos
        : (Array.isArray(payloadOrig.pontos_final) ? payloadOrig.pontos_final : (Array.isArray(payloadOrig.pontos) ? payloadOrig.pontos : []));

      const fechRow = {
        protocolo: protocolo,
        os_id: (fechExplicit && fechExplicit.os_id) || null,
        numero_fechamento: (fechExplicit && fechExplicit.numero_fechamento) || proximoNum,
        ponto_referencia: (fechExplicit && fechExplicit.ponto_referencia) || (fotosArr[0]?.plaqueta ? `Plaqueta ${fotosArr[0].plaqueta}` : 'Geral'),
        operador: (fechExplicit && fechExplicit.operador) || payloadOrig.operador_finalizacao || payloadOrig.operador || 'Técnico',
        data_fechamento: (fechExplicit && fechExplicit.data_fechamento) || payloadOrig.data_fechamento || new Date().toISOString(),
        relatorio_tecnico: (fechExplicit && fechExplicit.relatorio_tecnico) || payloadOrig.observacao_final || null,
        observacoes: (fechExplicit && fechExplicit.observacoes) || payloadOrig.observacao_final || null,
        texto_auditoria_ocr: (fechExplicit && fechExplicit.texto_auditoria_ocr) || payloadOrig.texto_auditoria_ocr || null,
        anexo_plaqueta_divergente: Boolean((fechExplicit && fechExplicit.anexo_plaqueta_divergente) || payloadOrig.anexo_plaqueta_divergente),
        materiais: (fechExplicit && fechExplicit.materiais) || payloadOrig.materiais || [],
        fotos: fotosArr
      };

      let { error } = await supabaseClient.from('fechamentos_os').insert([fechRow]);
      if (error) {
        console.warn(`⚠️ [OfflineSync] Falha ao inserir em fechamentos_os para ${protocolo}:`, error);
      } else {
        console.log(`✅ [OfflineSync] Fechamento #${fechRow.numero_fechamento} de ${protocolo} gravado em fechamentos_os.`);
      }
    } catch (e) {
      console.warn(`⚠️ [OfflineSync] Exceção ao sincronizar fechamentos_os para ${protocolo}:`, e);
    }
  }

  exibirNotificacaoToast(mensagem) {
    if (!document.body) return;

    const toast = document.createElement('div');
    toast.className = 'fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white font-bold text-xs px-5 py-3 rounded-2xl shadow-2xl border border-emerald-400 flex items-center gap-2 animate-fade-in';
    toast.innerHTML = `<span class="text-base">✅</span> <span>${mensagem}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => { toast.remove(); }, 5000);
  }
}

// Instância global do serviço
window.offlineSyncService = new OfflineSyncService();
