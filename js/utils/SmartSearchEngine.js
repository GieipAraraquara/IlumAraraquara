(function() {
    if (window.SmartSearchEngine) return;

    const MODES = {
        auto: {
            id: 'auto',
            label: 'Auto',
            shortLabel: 'Auto',
            icon: 'auto_awesome',
            prefix: '',
            placeholder: 'Ex: concluidas hoje, abertas 7d -praca, emergencial, P0123... (p:, e:, prob:, d:, s:, tec:)',
            pillClass: 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:bg-surface-container-high',
            chipClass: 'bg-surface-container-low text-on-surface border-outline-variant'
        },
        protocolo: {
            id: 'protocolo',
            label: 'Protocolo',
            shortLabel: 'Protocolo',
            icon: 'tag',
            prefix: 'p:',
            placeholder: 'Digite o protocolo (ex: P0123, I2026) ou P / I...',
            pillClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100',
            chipClass: 'bg-indigo-50 text-indigo-800 border-indigo-200'
        },
        endereco: {
            id: 'endereco',
            label: 'Endereço',
            shortLabel: 'Endereço',
            icon: 'location_on',
            prefix: 'e:',
            placeholder: 'Digite rua, avenida, praça, bairro ou coordenada...',
            pillClass: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100',
            chipClass: 'bg-sky-50 text-sky-800 border-sky-200'
        },
        problema: {
            id: 'problema',
            label: 'Problema',
            shortLabel: 'Problema',
            icon: 'bolt',
            prefix: 'prob:',
            placeholder: 'Ex: lâmpada queimada, acesa dia, quebrada, outro...',
            pillClass: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
            chipClass: 'bg-amber-50 text-amber-900 border-amber-200'
        },
        data: {
            id: 'data',
            label: 'Data',
            shortLabel: 'Data',
            icon: 'calendar_today',
            prefix: 'd:',
            placeholder: 'Ex: hoje, ontem, 7d, 30d, 26/11, 01/11 a 15/11, atrasada...',
            pillClass: 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100',
            chipClass: 'bg-teal-50 text-teal-900 border-teal-200'
        },
        status: {
            id: 'status',
            label: 'Status',
            shortLabel: 'Status',
            icon: 'flag',
            prefix: 's:',
            placeholder: 'Ex: em aberto, em andamento, concluída, pendente, bloqueada...',
            pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
            chipClass: 'bg-emerald-50 text-emerald-900 border-emerald-200'
        },
        tecnico: {
            id: 'tecnico',
            label: 'Técnico / Op.',
            shortLabel: 'Técnico',
            icon: 'engineering',
            prefix: 'tec:',
            placeholder: 'Nome do técnico ou operador (abertura ou finalização)...',
            pillClass: 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100',
            chipClass: 'bg-orange-50 text-orange-900 border-orange-200'
        },
        material: {
            id: 'material',
            label: 'Material',
            shortLabel: 'Material',
            icon: 'inventory_2',
            prefix: 'mat:',
            placeholder: 'Ex: LED 50W, Reator, Fotocélula, Cabo...',
            pillClass: 'bg-cyan-50 text-cyan-800 border-cyan-200 hover:bg-cyan-100',
            chipClass: 'bg-cyan-50 text-cyan-900 border-cyan-200'
        },
        marca: {
            id: 'marca',
            label: 'Marca / Fab.',
            shortLabel: 'Marca',
            icon: 'sell',
            prefix: 'marca:',
            placeholder: 'Ex: PHILIPS, OSRAM, PRÓPRIO, MÃO DE OBRA...',
            pillClass: 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100',
            chipClass: 'bg-purple-50 text-purple-900 border-purple-200'
        },
        glosa: {
            id: 'glosa',
            label: 'Glosa / TR',
            shortLabel: 'Glosa',
            icon: 'gavel',
            prefix: 'glosa:',
            placeholder: 'Ex: com glosa, conforme, 100%, anistiada, 7.1.4, 7.6.3, 8.7...',
            pillClass: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100',
            chipClass: 'bg-rose-50 text-rose-900 border-rose-200'
        },
        plaqueta: {
            id: 'plaqueta',
            label: 'Plaqueta',
            shortLabel: 'Plaqueta',
            icon: 'qr_code_2',
            prefix: 'pl:',
            placeholder: 'Digite o código da plaqueta (ex: C0012, P0550)...',
            pillClass: 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100',
            chipClass: 'bg-violet-50 text-violet-900 border-violet-200'
        },
        empresa: {
            id: 'empresa',
            label: 'Empresa',
            shortLabel: 'Empresa',
            icon: 'business',
            prefix: 'emp:',
            placeholder: 'Ex: FORTNORT, ILUMITERRA, Outra...',
            pillClass: 'bg-secondary-fixed/70 text-on-secondary-fixed-variant border-secondary/25 hover:bg-secondary-fixed',
            chipClass: 'bg-secondary-fixed text-on-secondary-fixed-variant border-secondary/25'
        },
        observacao: {
            id: 'observacao',
            label: 'Observação',
            shortLabel: 'Obs.',
            icon: 'info',
            prefix: 'obs:',
            placeholder: 'Ex: DUPLICADO, poste, remanejada...',
            pillClass: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
            chipClass: 'bg-amber-50 text-amber-900 border-amber-200'
        },
        nova_os: {
            id: 'nova_os',
            label: 'Nova OS',
            shortLabel: 'Nova OS',
            icon: 'add_location_alt',
            prefix: '+:',
            placeholder: 'Digite o endereço completo com número (ex: Rua Voluntários, 1400)...',
            pillClass: 'bg-secondary-fixed/70 text-on-secondary-fixed-variant border-secondary/25 hover:bg-secondary-fixed',
            chipClass: 'bg-secondary-fixed text-on-secondary-fixed-variant border-secondary/25'
        }
    };

    const STATUS_CATALOG = [
        { code: 'aberto', label: 'Em aberto', aliases: ['aberto', 'aberta', 'abertos', 'abertas', 'em aberto'] },
        { code: 'em_andamento', label: 'Em andamento', aliases: ['andamento', 'em andamento', 'iniciado', 'iniciada', 'iniciadas', 'execucao', 'em execucao'] },
        { code: 'concluida', label: 'Concluída', aliases: ['concluida', 'concluido', 'concluidas', 'concluidos', 'finalizada', 'finalizado', 'finalizadas', 'fechada', 'fechadas', 'fechado', 'resolvida', 'resolvidas'] },
        { code: 'bloqueada', label: 'Bloqueada', aliases: ['bloqueada', 'bloqueado', 'bloqueadas', 'bloqueados'] },
        { code: 'pendente', label: 'Pendente aprovação', aliases: ['pendente', 'pendentes', 'aprovacao', 'pendente aprovacao', 'aguardando'] },
        { code: 'cancelada', label: 'Cancelada', aliases: ['cancelada', 'cancelado', 'canceladas', 'cancelados'] },
        { code: 'rejeitada', label: 'Rejeitada / Recusada', aliases: ['rejeitada', 'rejeitado', 'rejeitadas', 'recusada', 'recusado', 'recusadas'] }
    ];

    const PROBLEM_CATALOG = [
        { code: 'lampada-queimada', label: 'Lâmpada Queimada', aliases: ['lampada queimada', 'queimada', 'queimado', 'apagada', 'apagado', 'desligada', 'sem luz', 'nao acende'] },
        { code: 'acesa-dia', label: 'Acesa Dia', aliases: ['acesa dia', 'acesa', 'aceso', 'ligada de dia', 'dia'] },
        { code: 'lampada-quebrada', label: 'Lâmpada Quebrada', aliases: ['lampada quebrada', 'quebrada', 'quebrado', 'danificada', 'caida'] },
        { code: 'outro', label: 'Outro', aliases: ['outro', 'outros', 'poste', 'braco', 'fiacao', 'rele'] }
    ];

    const ADDRESS_PREFIXES = [
        'rua', 'r.', 'r ', 'av', 'av.', 'avenida', 'praca', 'pç', 'pc', 'travessa', 'tv',
        'alameda', 'al.', 'rodovia', 'rod', 'estrada', 'estr', 'largo', 'jardim', 'jd',
        'vila', 'parque', 'pq', 'condominio', 'residencial', 'bairro', 'centro'
    ];

    function cleanStr(str) {
        return String(str || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function rawValueOr(v, fb) {
        return (v === undefined || v === null) ? fb : v;
    }

    function highlightText(text, terms) {
        const raw = String(text || '');
        if (!raw || !Array.isArray(terms) || terms.length === 0) {
            return escapeHtml(raw);
        }

        const validTerms = Array.from(new Set(
            terms.map(t => cleanStr(t)).filter(t => t.length >= 1)
        ));
        if (validTerms.length === 0) return escapeHtml(raw);

        let norm = '';
        const indexMap = [];
        for (let i = 0; i < raw.length; i++) {
            const ch = raw[i];
            const stripped = ch.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            for (let k = 0; k < stripped.length; k++) {
                norm += stripped[k];
                indexMap.push(i);
            }
        }

        const ranges = [];
        validTerms.forEach(term => {
            let startPos = 0;
            while (startPos < norm.length) {
                const idx = norm.indexOf(term, startPos);
                if (idx === -1) break;
                const origStart = indexMap[idx];
                const origEnd = indexMap[idx + term.length - 1] + 1;
                ranges.push([origStart, origEnd]);
                startPos = idx + term.length;
            }
        });

        if (ranges.length === 0) return escapeHtml(raw);

        ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const merged = [ranges[0]];
        for (let i = 1; i < ranges.length; i++) {
            const prev = merged[merged.length - 1];
            const curr = ranges[i];
            if (curr[0] <= prev[1]) {
                prev[1] = Math.max(prev[1], curr[1]);
            } else {
                merged.push(curr);
            }
        }

        let html = '';
        let cursor = 0;
        merged.forEach(([s, e]) => {
            if (s > cursor) html += escapeHtml(raw.slice(cursor, s));
            html += `<mark class="smart-search-mark">${escapeHtml(raw.slice(s, e))}</mark>`;
            cursor = e;
        });
        if (cursor < raw.length) html += escapeHtml(raw.slice(cursor));
        return html;
    }

    /**
     * Checks if user typed a prefix trigger at the start of the input
     */
    function consumePrefixTrigger(rawValue) {
        const text = String(rawValue || '');
        const trimmedStart = text.replace(/^\s+/, '');

        const colonMatch = trimmedStart.match(/^(\+|nova|novaos|p|prot|protocolo|os|e|end|endereco|endereço|local|prob|problema|d|data|dt|s|st|status|tec|tecnico|técnico|op|operador|por|mat|material|materiais|item|lum|luminaria|luminária|rele|relé|marca|fab|fabricante|glosa|gl|tr|infracao|infração|pl|plaq|plaqueta|emp|empresa|obs|observacao|observação):(.*)$/i);
        if (colonMatch) {
            const key = cleanStr(colonMatch[1]);
            const rest = colonMatch[2].replace(/^\s+/, '');
            if (colonMatch[1] === '+' || ['nova', 'novaos'].includes(key)) return { triggered: true, mode: 'nova_os', rest };
            if (['p', 'prot', 'protocolo', 'os'].includes(key)) return { triggered: true, mode: 'protocolo', rest };
            if (['e', 'end', 'endereco', 'local'].includes(key)) return { triggered: true, mode: 'endereco', rest };
            if (['prob', 'problema'].includes(key)) return { triggered: true, mode: 'problema', rest };
            if (['d', 'data', 'dt'].includes(key)) return { triggered: true, mode: 'data', rest };
            if (['s', 'st', 'status'].includes(key)) return { triggered: true, mode: 'status', rest };
            if (['tec', 'tecnico', 'op', 'operador', 'por'].includes(key)) return { triggered: true, mode: 'tecnico', rest };
            if (['mat', 'material', 'materiais', 'item', 'lum', 'luminaria', 'rele'].includes(key)) return { triggered: true, mode: 'material', rest };
            if (['marca', 'fab', 'fabricante'].includes(key)) return { triggered: true, mode: 'marca', rest };
            if (['glosa', 'gl', 'tr', 'infracao'].includes(key)) return { triggered: true, mode: 'glosa', rest };
            if (['pl', 'plaq', 'plaqueta'].includes(key)) return { triggered: true, mode: 'plaqueta', rest };
            if (['emp', 'empresa'].includes(key)) return { triggered: true, mode: 'empresa', rest };
            if (['obs', 'observacao'].includes(key)) return { triggered: true, mode: 'observacao', rest };
        }

        if (trimmedStart.startsWith('#')) {
            return { triggered: true, mode: 'protocolo', rest: trimmedStart.slice(1).replace(/^\s+/, '') };
        }
        if (trimmedStart.startsWith('@')) {
            return { triggered: true, mode: 'endereco', rest: trimmedStart.slice(1).replace(/^\s+/, '') };
        }
        if (trimmedStart.startsWith('!')) {
            return { triggered: true, mode: 'problema', rest: trimmedStart.slice(1).replace(/^\s+/, '') };
        }

        return { triggered: false, mode: null, rest: text };
    }

    function parseStatusCodes(query) {
        const raw = String(query || '').trim();
        if (!raw) return [];
        const parts = raw.split(/[,|]+/).map(p => cleanStr(p)).filter(Boolean);
        if (parts.length === 0) return [];
        const matched = [];
        parts.forEach(q => {
            STATUS_CATALOG.forEach(entry => {
                const labelNorm = cleanStr(entry.label);
                const codeNorm = cleanStr(entry.code.replace('_', ' '));
                const hit = entry.aliases.some(a => a === q || (q.length >= 3 && a.includes(q))) ||
                            (q.length >= 3 && (labelNorm.includes(q) || codeNorm.includes(q)));
                if (hit) matched.push(entry.code);
            });
        });
        return Array.from(new Set(matched));
    }

    function parseProblemCodes(query) {
        const q = cleanStr(query);
        if (!q) return [];
        const matched = [];
        PROBLEM_CATALOG.forEach(entry => {
            const labelNorm = cleanStr(entry.label);
            const hit = entry.aliases.some(a => a === q || (q.length >= 3 && a.includes(q))) ||
                        (q.length >= 3 && labelNorm.includes(q));
            if (hit) matched.push(entry.code);
        });
        return Array.from(new Set(matched));
    }

    function parseDatePart(partStr, fallbackYear) {
        const m = String(partStr || '').trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
        if (!m) return null;
        const day = parseInt(m[1], 10);
        const month = parseInt(m[2], 10);
        if (day < 1 || day > 31 || month < 1 || month > 12) return null;
        let year = fallbackYear || new Date().getFullYear();
        let hasYear = false;
        if (m[3]) {
            hasYear = true;
            year = m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
        }
        return { day, month, year, hasYear };
    }

    /**
     * Parses natural language dates, dd/mm, dd/mm/yyyy, mm/yyyy, ranges, and SLA keywords.
     * @param {string} raw
     * @param {'abertura'|'conclusao'} dateField Which date field to check for calendar dates
     */
    function parseDateQuery(raw, dateField = 'abertura') {
        const q = cleanStr(raw);
        if (!q) return null;

        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

        const getTargetDate = (item) => {
            if (!item) return null;
            const rawDate = dateField === 'conclusao'
                ? item.dataConclusao
                : (item.dataLiberacao || item.dataAbertura);
            if (!rawDate) return null;
            const d = rawDate instanceof Date ? rawDate : new Date(rawDate);
            return isNaN(d.getTime()) ? null : d;
        };

        if (q === 'hoje') {
            const dd = String(now.getDate()).padStart(2, '0');
            const mm = String(now.getMonth() + 1).padStart(2, '0');
            return {
                label: 'Hoje',
                dateField,
                highlightDateTerms: dateField === 'conclusao' ? [] : [`${dd}/${mm}`],
                predicate: (item) => {
                    const d = getTargetDate(item);
                    return Boolean(d && d >= todayStart && d <= todayEnd);
                }
            };
        }

        if (q === 'ontem') {
            const yStart = new Date(todayStart);
            yStart.setDate(yStart.getDate() - 1);
            const yEnd = new Date(yStart);
            yEnd.setHours(23, 59, 59, 999);
            const dd = String(yStart.getDate()).padStart(2, '0');
            const mm = String(yStart.getMonth() + 1).padStart(2, '0');
            return {
                label: 'Ontem',
                dateField,
                highlightDateTerms: dateField === 'conclusao' ? [] : [`${dd}/${mm}`],
                predicate: (item) => {
                    const d = getTargetDate(item);
                    return Boolean(d && d >= yStart && d <= yEnd);
                }
            };
        }

        if (q === 'anteontem') {
            const aStart = new Date(todayStart);
            aStart.setDate(aStart.getDate() - 2);
            const aEnd = new Date(aStart);
            aEnd.setHours(23, 59, 59, 999);
            const dd = String(aStart.getDate()).padStart(2, '0');
            const mm = String(aStart.getMonth() + 1).padStart(2, '0');
            return {
                label: 'Anteontem',
                dateField,
                highlightDateTerms: dateField === 'conclusao' ? [] : [`${dd}/${mm}`],
                predicate: (item) => {
                    const d = getTargetDate(item);
                    return Boolean(d && d >= aStart && d <= aEnd);
                }
            };
        }

        if (['7d', '7dias', '7 dias', 'semana', 'essa semana', 'ultima semana', 'ultimos 7 dias'].includes(q)) {
            const start = new Date(todayStart);
            start.setDate(start.getDate() - 7);
            return {
                label: 'Últimos 7 dias',
                dateField,
                highlightDateTerms: [],
                predicate: (item) => {
                    const d = getTargetDate(item);
                    return Boolean(d && d >= start && d <= todayEnd);
                }
            };
        }

        if (['30d', '30dias', '30 dias', 'mes', 'esse mes', 'ultimo mes', 'ultimos 30 dias'].includes(q)) {
            const start = new Date(todayStart);
            start.setDate(start.getDate() - 30);
            return {
                label: 'Últimos 30 dias',
                dateField,
                highlightDateTerms: [],
                predicate: (item) => {
                    const d = getTargetDate(item);
                    return Boolean(d && d >= start && d <= todayEnd);
                }
            };
        }

        if (['atrasada', 'atrasadas', 'atraso', 'sla', 'vencida', 'vencidas', 'sla vencido', 'fora do sla'].includes(q)) {
            return {
                label: 'SLA Atrasado',
                dateField: 'sla',
                highlightDateTerms: ['atrasada', 'atrasado', 'atraso'],
                isSlaQuery: true,
                predicate: (item) => {
                    if (!item || typeof item.calcularSLA !== 'function') return false;
                    const sla = item.calcularSLA();
                    return Boolean(sla && (sla.statusSla === 'atrasado' || (sla.label && cleanStr(sla.label).includes('atras'))));
                }
            };
        }

        if (['vencendo', 'critico', 'critica', 'criticas', 'urgente sla'].includes(q)) {
            return {
                label: 'SLA Crítico / Vencendo',
                dateField: 'sla',
                highlightDateTerms: ['Vence em'],
                isSlaQuery: true,
                predicate: (item) => {
                    if (!item || typeof item.calcularSLA !== 'function') return false;
                    const sla = item.calcularSLA();
                    return Boolean(sla && (sla.statusSla === 'critico' || sla.statusSla === 'amarelo'));
                }
            };
        }

        if (['no prazo', 'dentro do sla', 'no sla'].includes(q)) {
            return {
                label: 'Dentro do SLA',
                dateField: 'sla',
                highlightDateTerms: ['No SLA', 'restantes'],
                isSlaQuery: true,
                predicate: (item) => {
                    if (!item || typeof item.calcularSLA !== 'function') return false;
                    const sla = item.calcularSLA();
                    return Boolean(sla && sla.statusSla !== 'atrasado' && (!sla.label || !cleanStr(sla.label).includes('atras')));
                }
            };
        }

        const rangeMatch = q.match(/^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s*(?:a|ate|-|\.\.)\s*(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)$/);
        if (rangeMatch) {
            const p1 = parseDatePart(rangeMatch[1], now.getFullYear());
            const p2 = parseDatePart(rangeMatch[2], p1 ? p1.year : now.getFullYear());
            if (p1 && p2) {
                const start = new Date(p1.year, p1.month - 1, p1.day, 0, 0, 0, 0);
                const end = new Date(p2.year, p2.month - 1, p2.day, 23, 59, 59, 999);
                return {
                    label: `${rangeMatch[1]} a ${rangeMatch[2]}`,
                    dateField,
                    highlightDateTerms: [],
                    predicate: (item) => {
                        const d = getTargetDate(item);
                        return Boolean(d && d >= start && d <= end);
                    }
                };
            }
        }

        const single = parseDatePart(q);
        if (single) {
            const dd = String(single.day).padStart(2, '0');
            const mm = String(single.month).padStart(2, '0');
            return {
                label: single.hasYear ? `${dd}/${mm}/${single.year}` : `${dd}/${mm}`,
                dateField,
                highlightDateTerms: dateField === 'conclusao' ? [] : [`${dd}/${mm}`],
                predicate: (item) => {
                    const d = getTargetDate(item);
                    if (!d) return false;
                    if (d.getDate() !== single.day || (d.getMonth() + 1) !== single.month) return false;
                    if (single.hasYear && d.getFullYear() !== single.year) return false;
                    return true;
                }
            };
        }

        const monthYearMatch = q.match(/^(\d{1,2})\/(\d{4})$/);
        if (monthYearMatch) {
            const month = parseInt(monthYearMatch[1], 10);
            const year = parseInt(monthYearMatch[2], 10);
            if (month >= 1 && month <= 12) {
                const mm = String(month).padStart(2, '0');
                return {
                    label: `${mm}/${year}`,
                    dateField,
                    highlightDateTerms: dateField === 'conclusao' ? [] : [`/${mm}`],
                    predicate: (item) => {
                        const d = getTargetDate(item);
                        return Boolean(d && (d.getMonth() + 1) === month && d.getFullYear() === year);
                    }
                };
            }
        }

        return null;
    }

    /**
     * Extracts composite natural-language clauses in Auto mode:
     * - Exclusions: -praca, -concluida, -outro
     * - Multi-word & single-word status clauses: "concluidas", "em aberto", "em andamento"
     * - Date clauses: "hoje", "ontem", "7d", "26/11", "01/11 a 15/11" (uses dataConclusao if paired with concluida!)
     * - Operational / Audit / SLA tags: "emergencial", "praca", "viaria", "atrasada", "duplicata", "reparo recente", etc.
     * - Remaining free text tokens
     */
    function extractCompositeClauses(rawText) {
        let remaining = cleanStr(rawText);
        if (!remaining) {
            return {
                exclusions: [],
                statusCodes: [],
                dateSpecs: [],
                specialTags: [],
                remainingTokens: [],
                dateField: 'abertura',
                hasStatusClause: false
            };
        }

        const exclusions = [];
        const statusCodes = [];
        const dateSpecs = [];
        const specialTags = [];

        // 1. Extract exclusions like "-praca", "-concluida" (not "-23.5" coordinates)
        remaining = remaining.replace(/(?:^|\s)-([a-z][a-z0-9_-]{1,})/g, (m, term) => {
            exclusions.push(term.trim());
            return ' ';
        });

        // 2. Extract multi-word date ranges first (e.g. "01/11 a 15/11", "01/11..15/11")
        remaining = remaining.replace(/(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*(?:a|ate|-|\.\.)\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/g, (m, rng) => {
            dateSpecs.push(rng.trim());
            return ' ';
        });

        // 3. Extract multi-word special / status / date phrases
        const multiPhraseRules = [
            { pattern: /\bem aberto\b/g, type: 'status', value: 'aberto' },
            { pattern: /\bem andamento\b/g, type: 'status', value: 'em_andamento' },
            { pattern: /\bpendente(?:s)?(?: de)? aprovacao\b/g, type: 'status', value: 'pendente' },
            { pattern: /\bultimos 7 dias\b|\bultima semana\b|\bessa semana\b|\b7 dias\b/g, type: 'date', value: '7d' },
            { pattern: /\bultimos 30 dias\b|\bultimo mes\b|\besse mes\b|\b30 dias\b/g, type: 'date', value: '30d' },
            { pattern: /\bfora do sla\b|\bsla vencido\b/g, type: 'tag', value: 'atrasada', label: 'SLA Atrasado' },
            { pattern: /\bno prazo\b|\bdentro do sla\b|\bno sla\b/g, type: 'tag', value: 'no_prazo', label: 'No Prazo' },
            { pattern: /\breparo recente\b/g, type: 'tag', value: 'reparo_recente', label: 'Reparo Recente' },
            { pattern: /\bplaqueta divergente\b/g, type: 'tag', value: 'plaqueta_divergente', label: 'Plaqueta Divergente' },
            { pattern: /\bmaterial divergente\b/g, type: 'tag', value: 'material_divergente', label: 'Material Divergente' },
            { pattern: /\bproblema divergente\b/g, type: 'tag', value: 'problema_divergente', label: 'Problema Divergente' },
            { pattern: /\bsem foto\b|\banexo faltante\b/g, type: 'tag', value: 'anexo_faltante', label: 'Anexo Faltante' },
            { pattern: /\bcom glosa\b/g, type: 'tag', value: 'com_glosa', label: 'Com Glosa' },
            { pattern: /\bsem glosa\b/g, type: 'tag', value: 'sem_glosa', label: 'Sem Glosa' },
            { pattern: /\bglosa total\b/g, type: 'tag', value: 'glosa_total', label: 'Glosa Total (100%)' },
            { pattern: /\bmao de obra\b/g, type: 'tag', value: 'mao_de_obra', label: 'Mão de Obra (H)' },
            { pattern: /\bsomente materiais\b/g, type: 'tag', value: 'apenas_material', label: 'Somente Materiais' },
            { pattern: /\bauditoria pendente\b/g, type: 'tag', value: 'auditoria_pendente', label: 'Auditoria Pendente' },
            { pattern: /\bauditoria concluida\b/g, type: 'tag', value: 'auditoria_concluida', label: 'Auditoria Concluída' },
            { pattern: /\bsem coordenadas\b|\bsem coord\b/g, type: 'tag', value: 'sem_coordenadas', label: 'Sem Coordenadas' },
            { pattern: /\bsem luminaria\b|\bsem potencia\b/g, type: 'tag', value: 'sem_luminaria', label: 'Sem Luminária' },
            { pattern: /\bcom luminaria\b/g, type: 'tag', value: 'com_luminaria', label: 'Com Luminária' },
            { pattern: /\bsem rele\b/g, type: 'tag', value: 'sem_rele', label: 'Sem Relé' },
            { pattern: /\bcom rele\b/g, type: 'tag', value: 'com_rele', label: 'Com Relé' },
            { pattern: /\bcom observacao\b|\bcom obs\b/g, type: 'tag', value: 'com_obs', label: 'Com Observação' },
            { pattern: /\bnova plaqueta\b|\bnovas plaquetas\b/g, type: 'tag', value: 'nova_plaqueta', label: 'Nova Plaqueta' },
            { pattern: /\bdesvio alto\b/g, type: 'tag', value: 'desvio_alto', label: 'Desvio > 50m' },
            { pattern: /\bdesvio baixo\b/g, type: 'tag', value: 'desvio_baixo', label: 'Desvio <= 15m' },
            { pattern: /\bfoto(?:s)?(?: de)? problema\b|\bfoto(?:s)? antes\b/g, type: 'tag', value: 'foto_problema', label: 'Foto Problema (Antes)' },
            { pattern: /\bfoto(?:s)?(?: de)? reparo\b|\bfoto(?:s)? depois\b/g, type: 'tag', value: 'foto_reparo', label: 'Foto Reparo (Depois)' },
            { pattern: /\bfoto(?:s)?(?: de)? plaqueta\b/g, type: 'tag', value: 'foto_plaqueta', label: 'Foto Plaqueta' },
            { pattern: /\bfoto(?:s)?(?: de)? entrada\b/g, type: 'tag', value: 'foto_entrada', label: 'Foto Entrada (Praça)' },
            { pattern: /\bfoto(?:s)?(?: de| do)? andamento\b/g, type: 'tag', value: 'foto_andamento', label: 'Foto Andamento (Praça)' },
            { pattern: /\bmultiplos pontos\b|\bvarios pontos\b/g, type: 'tag', value: 'multiplos_pontos', label: 'Múltiplos Pontos' },
            { pattern: /\b2 eletricistas\b/g, type: 'tag', value: 'dupla', label: '2 Eletricistas' }
        ];

        multiPhraseRules.forEach(rule => {
            remaining = remaining.replace(rule.pattern, () => {
                if (rule.type === 'status') statusCodes.push(rule.value);
                else if (rule.type === 'date') dateSpecs.push(rule.value);
                else if (rule.type === 'tag') specialTags.push({ id: rule.value, label: rule.label });
                return ' ';
            });
        });

        // 4. Inspect remaining single tokens
        const tokens = remaining.split(/\s+/).filter(Boolean);
        const remainingTokens = [];

        const singleStatusMap = {
            aberto: 'aberto', aberta: 'aberto', abertos: 'aberto', abertas: 'aberto',
            andamento: 'em_andamento', iniciado: 'em_andamento', iniciada: 'em_andamento', iniciadas: 'em_andamento',
            concluida: 'concluida', concluido: 'concluida', concluidas: 'concluida', concluidos: 'concluida',
            finalizada: 'concluida', finalizado: 'concluida', finalizadas: 'concluida',
            fechada: 'concluida', fechadas: 'concluida', fechado: 'concluida',
            bloqueada: 'bloqueada', bloqueado: 'bloqueada', bloqueadas: 'bloqueada',
            pendente: 'pendente', pendentes: 'pendente',
            cancelada: 'cancelada', cancelado: 'cancelada', canceladas: 'cancelada',
            rejeitada: 'rejeitada', rejeitado: 'rejeitada', rejeitadas: 'rejeitada',
            recusada: 'rejeitada', recusado: 'rejeitada', recusadas: 'rejeitada'
        };

        const singleDateTokens = new Set(['hoje', 'ontem', 'anteontem', '7d', '7dias', 'semana', '30d', '30dias', 'mes']);

        const singleTagMap = {
            emergencial: { id: 'emergencial', label: 'Emergencial' },
            emergenciais: { id: 'emergencial', label: 'Emergencial' },
            praca: { id: 'praca', label: 'Praça' },
            pracas: { id: 'praca', label: 'Praça' },
            viaria: { id: 'viaria', label: 'Viária' },
            viarias: { id: 'viaria', label: 'Viária' },
            atrasada: { id: 'atrasada', label: 'SLA Atrasado' },
            atrasadas: { id: 'atrasada', label: 'SLA Atrasado' },
            atraso: { id: 'atrasada', label: 'SLA Atrasado' },
            vencida: { id: 'atrasada', label: 'SLA Atrasado' },
            vencidas: { id: 'atrasada', label: 'SLA Atrasado' },
            vencendo: { id: 'vencendo', label: 'Vencendo SLA' },
            critica: { id: 'vencendo', label: 'SLA Crítico' },
            criticas: { id: 'vencendo', label: 'SLA Crítico' },
            critico: { id: 'vencendo', label: 'SLA Crítico' },
            urgente: { id: 'urgente', label: 'Prioridade Urgente' },
            duplicata: { id: 'duplicata', label: 'Duplicata' },
            duplicatas: { id: 'duplicata', label: 'Duplicata' },
            duplicidade: { id: 'duplicata', label: 'Duplicata' },
            reincidencia: { id: 'reparo_recente', label: 'Reincidência / Garantia' },
            garantia: { id: 'reparo_recente', label: 'Reincidência / Garantia' },
            distancia: { id: 'distancia_100m', label: 'Distância > 100m' },
            divergente: { id: 'divergente', label: 'Com Divergência' },
            divergencia: { id: 'divergente', label: 'Com Divergência' },
            divergencias: { id: 'divergente', label: 'Com Divergência' },
            glosa: { id: 'com_glosa', label: 'Com Glosa' },
            glosas: { id: 'com_glosa', label: 'Com Glosa' },
            conforme: { id: 'sem_glosa', label: 'Sem Glosa' },
            conformes: { id: 'sem_glosa', label: 'Sem Glosa' },
            anistiada: { id: 'anistiada', label: 'Glosa Anistiada' },
            anistiadas: { id: 'anistiada', label: 'Glosa Anistiada' },
            anistia: { id: 'anistiada', label: 'Glosa Anistiada' },
            horas: { id: 'mao_de_obra', label: 'Mão de Obra (H)' },
            insumos: { id: 'apenas_material', label: 'Somente Materiais' },
            ativa: { id: 'plaqueta_ativa', label: 'Ativa' },
            ativas: { id: 'plaqueta_ativa', label: 'Ativas' },
            inativa: { id: 'plaqueta_inativa', label: 'Desativada' },
            inativas: { id: 'plaqueta_inativa', label: 'Desativadas' },
            desativada: { id: 'plaqueta_inativa', label: 'Desativada' },
            desativadas: { id: 'plaqueta_inativa', label: 'Desativadas' },
            duplicado: { id: 'duplicado', label: 'Duplicada' },
            duplicados: { id: 'duplicado', label: 'Duplicadas' },
            duplicada: { id: 'duplicado', label: 'Duplicada' },
            duplicadas: { id: 'duplicado', label: 'Duplicadas' },
            conflito: { id: 'conflito_poste', label: 'Conflito de Poste' },
            conflitos: { id: 'conflito_poste', label: 'Conflito de Poste' },
            dupla: { id: 'dupla', label: '2 Eletricistas' }
        };

        tokens.forEach(tok => {
            if (singleStatusMap[tok]) {
                statusCodes.push(singleStatusMap[tok]);
                return;
            }
            if (singleDateTokens.has(tok) || /^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?$/.test(tok) || /^\d{1,2}\/\d{4}$/.test(tok)) {
                dateSpecs.push(tok);
                return;
            }
            if (singleTagMap[tok]) {
                specialTags.push(singleTagMap[tok]);
                return;
            }
            remainingTokens.push(tok);
        });

        const uniqueStatuses = Array.from(new Set(statusCodes));
        const hasConcluida = uniqueStatuses.includes('concluida');
        const dateField = hasConcluida ? 'conclusao' : 'abertura';

        return {
            exclusions: Array.from(new Set(exclusions)),
            statusCodes: uniqueStatuses,
            dateSpecs: Array.from(new Set(dateSpecs)),
            specialTags,
            remainingTokens,
            dateField,
            hasStatusClause: uniqueStatuses.length > 0
        };
    }

    /**
     * Semantic intent detector for "Auto" mode
     */
    function detectQueryIntent(rawText, activeMode = 'auto') {
        const text = String(rawValueOr(rawText, '')).trim();
        const q = cleanStr(text);

        if (activeMode && activeMode !== 'auto' && MODES[activeMode]) {
            const modeMeta = MODES[activeMode];
            return {
                activeMode,
                detectedMode: activeMode,
                isAutoDetected: false,
                reason: `Modo fixo: ${modeMeta.label}`,
                badgeLabel: modeMeta.shortLabel,
                icon: modeMeta.icon,
                pillClass: modeMeta.pillClass,
                parsedDate: activeMode === 'data' ? parseDateQuery(text, 'abertura') : null,
                matchedStatusCodes: activeMode === 'status' ? parseStatusCodes(text) : [],
                matchedProblemCodes: activeMode === 'problema' ? parseProblemCodes(text) : [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        if (!q) {
            return {
                activeMode: 'auto',
                detectedMode: 'auto',
                isAutoDetected: false,
                reason: 'Busca inteligente automática',
                badgeLabel: 'Auto',
                icon: MODES.auto.icon,
                pillClass: MODES.auto.pillClass,
                parsedDate: null,
                matchedStatusCodes: [],
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        // Check composite clauses first
        const comp = extractCompositeClauses(text);
        if (comp.statusCodes.length > 0 && comp.dateSpecs.length > 0) {
            const stObj = STATUS_CATALOG.find(s => s.code === comp.statusCodes[0]);
            const dtParsed = parseDateQuery(comp.dateSpecs[0], comp.dateField);
            const dateKindLabel = comp.dateField === 'conclusao' ? 'Data de conclusão' : 'Data de abertura';
            return {
                activeMode: 'auto',
                detectedMode: 'status',
                isAutoDetected: true,
                reason: `${stObj ? stObj.label : comp.statusCodes[0]} + ${dateKindLabel}: ${dtParsed ? dtParsed.label : comp.dateSpecs[0]}${comp.remainingTokens.length ? ` + "${comp.remainingTokens.join(' ')}"` : ''}`,
                badgeLabel: 'Auto → Status + Data',
                icon: 'event_available',
                pillClass: MODES.status.pillClass,
                parsedDate: dtParsed,
                matchedStatusCodes: comp.statusCodes,
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        if (comp.exclusions.length > 0 && (comp.statusCodes.length > 0 || comp.dateSpecs.length > 0 || comp.specialTags.length > 0 || comp.remainingTokens.length > 0)) {
            return {
                activeMode: 'auto',
                detectedMode: 'auto',
                isAutoDetected: true,
                reason: `Filtrando com exclusão: exceto ${comp.exclusions.map(e => `"${e}"`).join(', ')}`,
                badgeLabel: 'Auto → c/ Exclusão',
                icon: 'rule',
                pillClass: MODES.auto.pillClass,
                parsedDate: comp.dateSpecs[0] ? parseDateQuery(comp.dateSpecs[0], comp.dateField) : null,
                matchedStatusCodes: comp.statusCodes,
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        if (comp.specialTags.length > 0 && comp.remainingTokens.length === 0 && comp.statusCodes.length === 0 && comp.dateSpecs.length === 0) {
            const tag = comp.specialTags[0];
            const isSla = ['atrasada', 'vencendo', 'no_prazo'].includes(tag.id);
            return {
                activeMode: 'auto',
                detectedMode: isSla ? 'data' : 'auto',
                isAutoDetected: true,
                reason: `Filtro operacional: ${comp.specialTags.map(t => t.label).join(' + ')}`,
                badgeLabel: `Auto → ${tag.label}`,
                icon: isSla ? 'timer' : (tag.id === 'emergencial' ? 'electric_bolt' : 'auto_awesome'),
                pillClass: isSla ? MODES.data.pillClass : (tag.id === 'emergencial' ? MODES.problema.pillClass : MODES.auto.pillClass),
                parsedDate: null,
                matchedStatusCodes: [],
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        // 1. Standalone Date intent
        const parsedDate = parseDateQuery(text, 'abertura');
        if (parsedDate) {
            return {
                activeMode: 'auto',
                detectedMode: 'data',
                isAutoDetected: true,
                reason: `Data detectada: ${parsedDate.label}`,
                badgeLabel: 'Auto → Data',
                icon: MODES.data.icon,
                pillClass: MODES.data.pillClass,
                parsedDate,
                matchedStatusCodes: [],
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        // 2. Protocol prefix pattern
        if (/^(p|i)[-/\s]?\d+/i.test(q) || /^\d{4}\/\d+/.test(q) || q === 'p' || q === 'i') {
            return {
                activeMode: 'auto',
                detectedMode: 'protocolo',
                isAutoDetected: true,
                reason: 'Padrão de Protocolo detectado',
                badgeLabel: 'Auto → Protocolo',
                icon: MODES.protocolo.icon,
                pillClass: MODES.protocolo.pillClass,
                parsedDate: null,
                matchedStatusCodes: [],
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        // 3. Status exact/strong keyword
        const statusCodes = parseStatusCodes(text);
        const exactStatusHit = STATUS_CATALOG.some(s => s.aliases.includes(q) || cleanStr(s.label) === q);
        if (statusCodes.length > 0 && (exactStatusHit || q.length >= 4)) {
            return {
                activeMode: 'auto',
                detectedMode: 'status',
                isAutoDetected: true,
                reason: 'Status detectado',
                badgeLabel: 'Auto → Status',
                icon: MODES.status.icon,
                pillClass: MODES.status.pillClass,
                parsedDate: null,
                matchedStatusCodes: statusCodes,
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        // 4. Problem keyword
        const problemCodes = parseProblemCodes(text);
        const exactProblemHit = PROBLEM_CATALOG.some(p => p.aliases.some(a => a === q || (q.length >= 4 && a.includes(q))));
        if (problemCodes.length > 0 && exactProblemHit) {
            return {
                activeMode: 'auto',
                detectedMode: 'problema',
                isAutoDetected: true,
                reason: 'Problema detectado',
                badgeLabel: 'Auto → Problema',
                icon: MODES.problema.icon,
                pillClass: MODES.problema.pillClass,
                parsedDate: null,
                matchedStatusCodes: [],
                matchedProblemCodes: problemCodes,
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        // 5. Coordinate or explicit street/place prefix
        const isCoord = /^-?\d{1,2}\.\d+/.test(q);
        const isAddressPrefix = ADDRESS_PREFIXES.some(pref => q.startsWith(pref + ' ') || q === pref.trim());
        if (isCoord || isAddressPrefix) {
            return {
                activeMode: 'auto',
                detectedMode: 'endereco',
                isAutoDetected: true,
                reason: isCoord ? 'Coordenada detectada' : 'Logradouro/Praça detectado',
                badgeLabel: 'Auto → Endereço',
                icon: MODES.endereco.icon,
                pillClass: MODES.endereco.pillClass,
                parsedDate: null,
                matchedStatusCodes: [],
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        // 6. Pure digits (could be Protocolo or Plaqueta)
        if (/^\d{2,}$/.test(q)) {
            return {
                activeMode: 'auto',
                detectedMode: 'protocolo',
                isAutoDetected: true,
                reason: 'Código numérico (Protocolo ou Plaqueta)',
                badgeLabel: 'Auto → Prot./Plaq.',
                icon: MODES.protocolo.icon,
                pillClass: MODES.protocolo.pillClass,
                parsedDate: null,
                matchedStatusCodes: [],
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: true
            };
        }

        // 7. Multi-token general search
        const tokens = q.split(/\s+/).filter(Boolean);
        if (tokens.length > 1) {
            return {
                activeMode: 'auto',
                detectedMode: 'auto',
                isAutoDetected: true,
                reason: `Busca combinada (${tokens.length} termos)`,
                badgeLabel: `Auto (${tokens.length} termos)`,
                icon: MODES.auto.icon,
                pillClass: MODES.auto.pillClass,
                parsedDate: null,
                matchedStatusCodes: [],
                matchedProblemCodes: [],
                isAmbiguousProtocolOrPlaqueta: false
            };
        }

        return {
            activeMode: 'auto',
            detectedMode: 'auto',
            isAutoDetected: true,
            reason: 'Busca em todos os campos',
            badgeLabel: 'Auto → Geral',
            icon: MODES.auto.icon,
            pillClass: MODES.auto.pillClass,
            parsedDate: null,
            matchedStatusCodes: [],
            matchedProblemCodes: [],
            isAmbiguousProtocolOrPlaqueta: false
        };
    }

    function getProblemDisplayLabel(item) {
        const map = {
            'lampada-queimada': 'Lâmpada Queimada',
            'acesa-dia': 'Acesa Dia',
            'lampada-quebrada': 'Lâmpada Quebrada',
            'outro': 'Outro'
        };
        return map[item.problemSelectValue] || item.problemaInicial || 'Outro';
    }

    function getFullFormattedDate(dateObj) {
        if (!dateObj) return '';
        const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
        if (isNaN(d.getTime())) return '';
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        return `${dd}/${mm}/${yyyy}`;
    }

    function matchesSpecialTag(item, tagId, highlights) {
        const slaInfo = (typeof item.calcularSLA === 'function') ? item.calcularSLA() : null;
        const prioNorm = cleanStr(item.prioridade || '');
        const motivoNorm = cleanStr(item.motivoAprovacao || '');

        switch (tagId) {
            case 'emergencial':
                if (item.isDireto) {
                    highlights.protocolo.push('Emergencial');
                    return true;
                }
                return false;
            case 'praca':
                return Boolean(item.isPraca);
            case 'viaria':
                return !item.isPraca;
            case 'atrasada':
                if (slaInfo && (slaInfo.statusSla === 'atrasado' || (slaInfo.label && cleanStr(slaInfo.label).includes('atras')))) {
                    highlights.sla.push('atrasada', 'atrasado', 'atraso');
                    return true;
                }
                return false;
            case 'vencendo':
                if (slaInfo && (slaInfo.statusSla === 'critico' || slaInfo.statusSla === 'amarelo')) {
                    highlights.sla.push('Vence em');
                    return true;
                }
                return false;
            case 'no_prazo':
                if (slaInfo && slaInfo.statusSla !== 'atrasado' && (!slaInfo.label || !cleanStr(slaInfo.label).includes('atras'))) {
                    highlights.sla.push('No SLA', 'restantes');
                    return true;
                }
                return false;
            case 'urgente':
                return prioNorm.includes('urg') || prioNorm.includes('emerg') || prioNorm.includes('crit');
            case 'duplicata':
                return motivoNorm.includes('duplicat') || motivoNorm.includes('duplicid');
            case 'reparo_recente':
                return Boolean(item.isReincidencia30d || item.isPlaquetaProblematica) || motivoNorm.includes('reparo recente') || motivoNorm.includes('reincid');
            case 'distancia_100m':
                return Boolean(item.isDistanciaAcima100m);
            case 'plaqueta_divergente':
                return Boolean(item.isPlaquetaDivergente || item.anexoPlaquetaDivergente);
            case 'material_divergente':
                return Boolean(item.isMaterialDivergente);
            case 'problema_divergente':
                return Boolean(item.isProblemaDivergente);
            case 'anexo_faltante':
                return Boolean(item.isAnexoFaltante || item.anexoFaltante || (item.audit && item.audit.anexo_faltante));
            case 'divergente':
                return Boolean(item.hasDivergence);
            case 'com_glosa':
                return Array.isArray(item.glosas) && item.glosas.length > 0;
            case 'auditoria_pendente':
                return !item.isAuditoriaConcluida && cleanStr(item.statusAuditoria) !== 'concluida';
            case 'auditoria_concluida':
                return Boolean(item.isAuditoriaConcluida) || cleanStr(item.statusAuditoria) === 'concluida';
            case 'multiplos_pontos':
                return (Array.isArray(item.addressPointsIniciais) && item.addressPointsIniciais.length > 1) || (Number(item.qtdInicial || 1) > 1);
            case 'dupla':
                return Number(item.qtdEletricistas || 1) >= 2;
            default:
                return false;
        }
    }

    function getFechamentosSearchInfo(item, fmt) {
        const plaquetas = new Set();
        const operadores = new Set();
        const problemas = new Set();
        const coordenadas = new Set();
        const textos = [];
        const materiais = [];

        if (!item) {
            return { plaquetas: [], operadores: [], problemas: [], coordenadas: [], textos: '', materiais: [] };
        }

        const addPlaq = (val) => {
            const s = fmt ? fmt(val) : String(val || '').trim();
            if (s && s !== 'Não informada' && s !== '---' && s !== 'null' && !s.toUpperCase().includes('FOTOS_COMPLEMENTARES')) {
                plaquetas.add(s);
            }
        };

        addPlaq(item.plaquetaInicial);
        addPlaq(item.plaquetaFinal);

        if (Array.isArray(item.plaquetasFinalList)) {
            item.plaquetasFinalList.forEach(addPlaq);
        }

        const fechList = Array.isArray(item.fechamentosList)
            ? item.fechamentosList
            : (Array.isArray(item.fechamentosRaw) ? item.fechamentosRaw : (Array.isArray(item.fechamentos_os) ? item.fechamentos_os : []));

        fechList.forEach(f => {
            if (!f || typeof f !== 'object') return;
            if (f.operador) operadores.add(String(f.operador).trim());
            if (f.relatorio_tecnico) textos.push(String(f.relatorio_tecnico));
            if (f.observacoes) textos.push(String(f.observacoes));
            if (f.ponto_referencia) textos.push(String(f.ponto_referencia));
            if (f.motivo_desconsideracao) textos.push(String(f.motivo_desconsideracao));

            if (f.materiais) {
                if (window.ChamadoModel && typeof window.ChamadoModel.parseMaterialsList === 'function') {
                    const parsed = window.ChamadoModel.parseMaterialsList(f.materiais);
                    if (Array.isArray(parsed)) materiais.push(...parsed);
                } else if (Array.isArray(f.materiais)) {
                    f.materiais.forEach(m => {
                        if (typeof m === 'string') materiais.push(m);
                        else if (m && typeof m === 'object') materiais.push(m.nome || m.descricao || m.material || JSON.stringify(m));
                    });
                } else if (typeof f.materiais === 'string') {
                    materiais.push(f.materiais);
                }
            }

            let pts = f.pontos || f.fotos;
            if (typeof pts === 'string') {
                try { pts = JSON.parse(pts); } catch (e) { pts = null; }
            }
            if (Array.isArray(pts)) {
                pts.forEach(pt => {
                    if (!pt || typeof pt !== 'object') return;
                    addPlaq(pt.plaqueta || pt.plaqueta_final || pt.plaqueta_inicial);
                    const prob = pt.problema_encontrado || pt.problema;
                    if (prob) problemas.add(String(prob).trim());
                    const coord = pt.coordenada_reparo || pt.coordenada || (pt.lat && pt.lng ? `${pt.lat}, ${pt.lng}` : '');
                    if (coord) coordenadas.add(String(coord).trim());
                    if (pt.endereco || pt.local) textos.push(String(pt.endereco || pt.local));
                });
            }
        });

        return {
            plaquetas: Array.from(plaquetas),
            operadores: Array.from(operadores),
            problemas: Array.from(problemas),
            coordenadas: Array.from(coordenadas),
            textos: textos.join(' '),
            materiais
        };
    }

    function getMaterialsText(item) {
        if (!item) return '';
        const parts = [];
        if (window.ChamadoModel && typeof window.ChamadoModel.parseMaterialsList === 'function') {
            const list = window.ChamadoModel.parseMaterialsList(item.materialUtilizado);
            if (Array.isArray(list) && list.length > 0) parts.push(...list);
        } else if (item.materialUtilizado) {
            parts.push(typeof item.materialUtilizado === 'string' ? item.materialUtilizado : JSON.stringify(item.materialUtilizado));
        }

        // Inclui materiais de todos os fechamentos (inclusive desconsiderados) apenas para busca
        const fechInfo = getFechamentosSearchInfo(item);
        if (fechInfo.materiais.length > 0) {
            parts.push(...fechInfo.materiais);
        }
        return parts.join(', ');
    }

    function matchSingleTokenAllFields(item, token, fmt, highlights) {
        const fechInfo = getFechamentosSearchInfo(item, fmt);
        const protStr = fmt(item.protocolo);
        const protClean = cleanStr(protStr);
        const plaqIni = fmt(item.plaquetaInicial);
        const plaqFin = fmt(item.plaquetaFinal);
        const allPlaqs = fechInfo.plaquetas;
        const addrStr = fmt(item.endereco);
        const pracaStr = fmt(item.pracaNome);
        const ptsList = Array.isArray(item.addressPointsIniciais) ? item.addressPointsIniciais.map(p => fmt(p)) : [];
        const coordIni = fmt(item.coordenadaInicial);
        const coordRep = fmt(item.coordenadaReparo);
        const probIni = fmt(item.problemaInicial);
        const probEnc = fmt(item.problemaEncontrado);
        const probLabel = getProblemDisplayLabel(item);
        const dateShort = item.formattedDateShort || '';
        const dateFull = getFullFormattedDate(item.dataAbertura);
        const dateLibShort = item.formattedDateLiberacaoShort && item.formattedDateLiberacaoShort !== '--/--' ? item.formattedDateLiberacaoShort : '';
        const dateLibFull = getFullFormattedDate(item.dataLiberacao);
        const dateConcShort = item.formattedDateConclusaoShort || '';
        const dateConcFull = getFullFormattedDate(item.dataConclusao);
        const statusLabel = item.statusBadgeLabel || '';
        const statusNorm = item.normalizedStatus || '';
        const statusRaw = item.rawStatus || '';
        const municipe = fmt(item.municipeNome);
        const opAbert = item.operadorAbertura || '';
        const opFin = [item.operadorFinalizacao || '', ...fechInfo.operadores].filter(Boolean).join(' ');
        const motivo = item.motivoAprovacao || '';
        const prio = item.prioridade || '';
        const materialsStr = getMaterialsText(item);
        const slaInfo = (typeof item.calcularSLA === 'function') ? item.calcularSLA() : null;
        const slaLabel = slaInfo && slaInfo.label ? slaInfo.label : '';

        let tokenMatched = false;
        let score = 0;

        if (protClean.includes(token)) {
            tokenMatched = true;
            score += protClean === token ? 100 : (protClean.startsWith(token) ? 75 : 55);
            highlights.protocolo.push(token);
        }
        if (cleanStr(plaqIni).includes(token) || cleanStr(plaqFin).includes(token) || allPlaqs.some(pl => cleanStr(pl).includes(token))) {
            tokenMatched = true;
            score += 65;
            highlights.endereco.push(token);
        }
        if (
            cleanStr(addrStr).includes(token) ||
            cleanStr(pracaStr).includes(token) ||
            ptsList.some(pt => cleanStr(pt).includes(token)) ||
            cleanStr(coordIni).includes(token) ||
            cleanStr(coordRep).includes(token) ||
            fechInfo.coordenadas.some(c => cleanStr(c).includes(token)) ||
            cleanStr(fechInfo.textos).includes(token)
        ) {
            tokenMatched = true;
            score += 55;
            highlights.endereco.push(token);
        }
        if (
            cleanStr(probIni).includes(token) ||
            cleanStr(probEnc).includes(token) ||
            cleanStr(probLabel).includes(token) ||
            fechInfo.problemas.some(p => cleanStr(p).includes(token)) ||
            (token.length >= 4 && parseProblemCodes(token).includes(item.problemSelectValue))
        ) {
            tokenMatched = true;
            score += 50;
            highlights.problema.push(token);
        }
        if (
            cleanStr(dateShort).includes(token) ||
            cleanStr(dateFull).includes(token) ||
            cleanStr(dateLibShort).includes(token) ||
            cleanStr(dateLibFull).includes(token) ||
            cleanStr(dateConcShort).includes(token) ||
            cleanStr(dateConcFull).includes(token) ||
            cleanStr(slaLabel).includes(token)
        ) {
            tokenMatched = true;
            score += 45;
            highlights.data.push(token);
            if (cleanStr(slaLabel).includes(token)) highlights.sla.push(token);
        }
        if (
            cleanStr(statusLabel).includes(token) ||
            cleanStr(statusNorm.replace('_', ' ')).includes(token) ||
            cleanStr(statusRaw).includes(token) ||
            (token.length >= 4 && parseStatusCodes(token).includes(statusNorm))
        ) {
            tokenMatched = true;
            score += 45;
            highlights.status.push(token);
        }
        if (
            cleanStr(opAbert).includes(token) ||
            cleanStr(opFin).includes(token) ||
            cleanStr(municipe).includes(token) ||
            cleanStr(motivo).includes(token) ||
            cleanStr(prio).includes(token) ||
            cleanStr(materialsStr).includes(token)
        ) {
            tokenMatched = true;
            score += 40;
            if (cleanStr(opFin).includes(token) || cleanStr(opAbert).includes(token)) {
                highlights.tecnico.push(token);
            }
            if (cleanStr(materialsStr).includes(token)) {
                highlights.material = highlights.material || [];
                highlights.material.push(token);
            }
        }

        return { matched: tokenMatched, score };
    }

    /**
     * Evaluates a single criterion ({ mode, value }) against a ChamadoModel item.
     */
    function parseMultiProtocolTokens(tokensOrStr) {
        const parts = Array.isArray(tokensOrStr)
            ? tokensOrStr.map(t => cleanStr(t)).filter(Boolean)
            : String(tokensOrStr || '').split(/[\s,;]+/).map(t => cleanStr(t)).filter(Boolean);
        if (parts.length <= 1) return null;
        const looksLikeProtocol = (t) => /^[pi][a-z0-9]{3,}$/i.test(t) || /^\d{4,}$/.test(t);
        return parts.every(looksLikeProtocol) ? parts : null;
    }

    function evaluateCriterion(item, mode, rawValue, fmt) {
        const val = String(rawValue || '').trim();
        if (!val) return { matched: true, score: 0, matchedFields: [], highlightTermsByField: {} };

        const fechInfo = getFechamentosSearchInfo(item, fmt);
        const q = cleanStr(val);
        const protStr = fmt(item.protocolo);
        const protClean = cleanStr(protStr);
        const plaqIni = fmt(item.plaquetaInicial);
        const plaqFin = fmt(item.plaquetaFinal);
        const allPlaqs = fechInfo.plaquetas;
        const addrStr = fmt(item.endereco);
        const pracaStr = fmt(item.pracaNome);
        const ptsList = Array.isArray(item.addressPointsIniciais) ? item.addressPointsIniciais.map(p => fmt(p)) : [];
        const coordIni = fmt(item.coordenadaInicial);
        const coordRep = fmt(item.coordenadaReparo);
        const probIni = fmt(item.problemaInicial);
        const probEnc = fmt(item.problemaEncontrado);
        const probLabel = getProblemDisplayLabel(item);
        const dateShort = item.formattedDateShort || '';
        const dateFull = getFullFormattedDate(item.dataAbertura);
        const dateLibShort = item.formattedDateLiberacaoShort && item.formattedDateLiberacaoShort !== '--/--' ? item.formattedDateLiberacaoShort : '';
        const dateLibFull = getFullFormattedDate(item.dataLiberacao);
        const statusLabel = item.statusBadgeLabel || '';
        const statusNorm = item.normalizedStatus || '';
        const statusRaw = item.rawStatus || '';
        const opAbert = item.operadorAbertura || '';
        const opFin = [item.operadorFinalizacao || '', ...fechInfo.operadores].filter(Boolean).join(' ');
        const userEmail = item.userEmail || '';

        const slaInfo = (typeof item.calcularSLA === 'function') ? item.calcularSLA() : null;
        const slaLabel = slaInfo && slaInfo.label ? slaInfo.label : '';

        const highlights = {
            protocolo: [],
            data: [],
            sla: [],
            endereco: [],
            problema: [],
            status: [],
            tecnico: []
        };
        const matchedFields = [];
        let score = 0;

        if (mode === 'protocolo') {
            const parts = val.split(/[\s,;]+/).map(t => t.trim()).filter(Boolean);
            for (const part of parts) {
                const pq = cleanStr(part);
                if (!pq) continue;
                if (protClean === pq) {
                    score = Math.max(score, 100);
                    matchedFields.push('protocolo');
                    highlights.protocolo.push(part);
                } else if (protClean.startsWith(pq)) {
                    score = Math.max(score, 80);
                    matchedFields.push('protocolo');
                    highlights.protocolo.push(part);
                } else if (protClean.includes(pq)) {
                    score = Math.max(score, 60);
                    matchedFields.push('protocolo');
                    highlights.protocolo.push(part);
                }
            }
            return { matched: matchedFields.length > 0, score, matchedFields: Array.from(new Set(matchedFields)), highlightTermsByField: highlights };
        }

        if (mode === 'plaqueta') {
            const matchedPlaq = cleanStr(plaqIni).includes(q)
                || cleanStr(plaqFin).includes(q)
                || allPlaqs.some(pl => cleanStr(pl).includes(q));
            if (matchedPlaq) {
                const exactHit = cleanStr(plaqIni) === q || cleanStr(plaqFin) === q || allPlaqs.some(pl => cleanStr(pl) === q);
                score = exactHit ? 95 : 70;
                matchedFields.push('plaqueta');
                highlights.endereco.push(val);
            }
            return { matched: matchedFields.length > 0, score, matchedFields, highlightTermsByField: highlights };
        }

        if (mode === 'endereco') {
            const addrHit = cleanStr(addrStr).includes(q) ||
                cleanStr(pracaStr).includes(q) ||
                ptsList.some(pt => cleanStr(pt).includes(q)) ||
                cleanStr(coordIni).includes(q) ||
                cleanStr(coordRep).includes(q) ||
                fechInfo.coordenadas.some(c => cleanStr(c).includes(q)) ||
                cleanStr(fechInfo.textos).includes(q);
            if (addrHit) {
                score = cleanStr(pracaStr).startsWith(q) || cleanStr(addrStr).startsWith(q) ? 80 : 60;
                matchedFields.push('endereco');
                highlights.endereco.push(val);
            }
            return { matched: matchedFields.length > 0, score, matchedFields, highlightTermsByField: highlights };
        }

        if (mode === 'problema') {
            const probCodes = parseProblemCodes(val);
            const codeMatch = probCodes.length > 0 && probCodes.includes(item.problemSelectValue);
            const textMatch = cleanStr(probIni).includes(q) ||
                cleanStr(probEnc).includes(q) ||
                cleanStr(probLabel).includes(q) ||
                fechInfo.problemas.some(p => cleanStr(p).includes(q));
            if (codeMatch || textMatch) {
                score = 75;
                matchedFields.push('problema');
                highlights.problema.push(val);
            }
            return { matched: matchedFields.length > 0, score, matchedFields, highlightTermsByField: highlights };
        }

        if (mode === 'data') {
            const parsedDate = parseDateQuery(val, 'abertura');
            if (parsedDate) {
                if (parsedDate.predicate(item)) {
                    score = 80;
                    matchedFields.push('data');
                    if (parsedDate.isSlaQuery) {
                        highlights.sla.push(...(parsedDate.highlightDateTerms || []));
                    } else if (parsedDate.highlightDateTerms && parsedDate.highlightDateTerms.length > 0) {
                        highlights.data.push(...parsedDate.highlightDateTerms);
                    } else if (dateShort) {
                        highlights.data.push(dateShort);
                    }
                }
            } else if (
                cleanStr(dateShort).includes(q) ||
                cleanStr(dateFull).includes(q) ||
                cleanStr(dateLibShort).includes(q) ||
                cleanStr(dateLibFull).includes(q) ||
                cleanStr(slaLabel).includes(q)
            ) {
                score = 60;
                matchedFields.push('data');
                highlights.data.push(val);
                if (cleanStr(slaLabel).includes(q)) highlights.sla.push(val);
            }
            return { matched: matchedFields.length > 0, score, matchedFields, highlightTermsByField: highlights };
        }

        if (mode === 'status') {
            const statusCodes = parseStatusCodes(val);
            const codeMatch = statusCodes.length > 0 && statusCodes.includes(statusNorm);
            const textMatch = cleanStr(statusLabel).includes(q) ||
                cleanStr(statusNorm.replace('_', ' ')).includes(q) ||
                cleanStr(statusRaw).includes(q);
            if (codeMatch || textMatch) {
                score = 80;
                matchedFields.push('status');
                highlights.status.push(val);
            }
            return { matched: matchedFields.length > 0, score, matchedFields, highlightTermsByField: highlights };
        }

        if (mode === 'tecnico') {
            if (
                cleanStr(opFin).includes(q) ||
                cleanStr(opAbert).includes(q) ||
                cleanStr(userEmail).includes(q)
            ) {
                score = cleanStr(opFin).includes(q) ? 85 : 70;
                matchedFields.push('tecnico');
                highlights.tecnico.push(val);
            }
            return { matched: matchedFields.length > 0, score, matchedFields, highlightTermsByField: highlights };
        }

        if (mode === 'material') {
            const materialsStr = getMaterialsText(item);
            if (cleanStr(materialsStr).includes(q)) {
                score = 80;
                matchedFields.push('material');
                highlights.material = [val];
            }
            return { matched: matchedFields.length > 0, score, matchedFields, highlightTermsByField: highlights };
        }

        // Mode === 'auto' -> Composite semantic + multi-token + exclusions
        const comp = extractCompositeClauses(val);
        const hasAnyComposite = comp.statusCodes.length > 0 || comp.dateSpecs.length > 0 || comp.specialTags.length > 0 || comp.exclusions.length > 0;

        if (hasAnyComposite) {
            let totalScore = 0;

            // 1. Check status clauses
            if (comp.statusCodes.length > 0) {
                if (!comp.statusCodes.includes(statusNorm)) {
                    return { matched: false, score: 0, matchedFields: [], highlightTermsByField: highlights };
                }
                totalScore += 55;
                matchedFields.push('status');
                if (statusLabel) highlights.status.push(statusLabel);
            }

            // 2. Check date clauses (respecting dateField: 'conclusao' vs 'abertura')
            for (const ds of comp.dateSpecs) {
                const parsedDate = parseDateQuery(ds, comp.dateField);
                if (!parsedDate || !parsedDate.predicate(item)) {
                    return { matched: false, score: 0, matchedFields: [], highlightTermsByField: highlights };
                }
                totalScore += 55;
                matchedFields.push('data');
                if (parsedDate.isSlaQuery) {
                    highlights.sla.push(...(parsedDate.highlightDateTerms || []));
                } else if (parsedDate.highlightDateTerms?.length) {
                    highlights.data.push(...parsedDate.highlightDateTerms);
                }
            }

            // 3. Check operational / SLA / audit special tags
            for (const tag of comp.specialTags) {
                if (!matchesSpecialTag(item, tag.id, highlights)) {
                    return { matched: false, score: 0, matchedFields: [], highlightTermsByField: highlights };
                }
                totalScore += 50;
                matchedFields.push(tag.id);
            }

            // 4. Check exclusions (-praca, -concluida, -outro, etc.)
            for (const excl of comp.exclusions) {
                const exclComp = extractCompositeClauses(excl);
                if (exclComp.statusCodes.length > 0 && exclComp.statusCodes.includes(statusNorm)) {
                    return { matched: false, score: 0, matchedFields: [], highlightTermsByField: highlights };
                }
                if (exclComp.specialTags.length > 0 && exclComp.specialTags.some(t => matchesSpecialTag(item, t.id, { protocolo: [], sla: [] }))) {
                    return { matched: false, score: 0, matchedFields: [], highlightTermsByField: highlights };
                }
                const dummyHl = { protocolo: [], data: [], sla: [], endereco: [], problema: [], status: [], tecnico: [] };
                const hitExcl = matchSingleTokenAllFields(item, excl, fmt, dummyHl);
                if (hitExcl.matched) {
                    return { matched: false, score: 0, matchedFields: [], highlightTermsByField: highlights };
                }
            }

            // 5. Check remaining positive tokens (OR if multiple protocol codes, else AND)
            const multiProtComp = parseMultiProtocolTokens(comp.remainingTokens);
            if (multiProtComp) {
                const protClean = cleanStr(fmt(item.protocolo));
                let anyHit = false;
                for (const pq of multiProtComp) {
                    if (protClean === pq || protClean.startsWith(pq) || protClean.includes(pq)) {
                        anyHit = true;
                        totalScore += (protClean === pq ? 100 : 70);
                        matchedFields.push('protocolo');
                        highlights.protocolo.push(pq);
                    }
                }
                if (!anyHit) {
                    return { matched: false, score: 0, matchedFields: [], highlightTermsByField: highlights };
                }
            } else {
                for (const token of comp.remainingTokens) {
                    const tokRes = matchSingleTokenAllFields(item, token, fmt, highlights);
                    if (!tokRes.matched) {
                        return { matched: false, score: 0, matchedFields: [], highlightTermsByField: highlights };
                    }
                    totalScore += tokRes.score;
                }
            }

            return {
                matched: true,
                score: totalScore || 60,
                matchedFields: Array.from(new Set(matchedFields)),
                highlightTermsByField: highlights
            };
        }

        // Standard multi-token search (OR if multiple protocol codes, else AND)
        const tokens = q.split(/[\s,;]+/).filter(Boolean);
        if (tokens.length === 0) return { matched: true, score: 0, matchedFields: [], highlightTermsByField: highlights };

        const multiProtStd = parseMultiProtocolTokens(tokens);
        if (multiProtStd) {
            const protClean = cleanStr(fmt(item.protocolo));
            let bestScore = 0;
            for (const pq of multiProtStd) {
                if (protClean === pq || protClean.startsWith(pq) || protClean.includes(pq)) {
                    bestScore = Math.max(bestScore, protClean === pq ? 100 : 70);
                    matchedFields.push('protocolo');
                    highlights.protocolo.push(pq);
                }
            }
            return { matched: matchedFields.length > 0, score: bestScore, matchedFields: Array.from(new Set(matchedFields)), highlightTermsByField: highlights };
        }

        let totalScore = 0;
        for (const token of tokens) {
            const tokRes = matchSingleTokenAllFields(item, token, fmt, highlights);
            if (!tokRes.matched) {
                return { matched: false, score: 0, matchedFields: [], highlightTermsByField: highlights };
            }
            totalScore += tokRes.score;
        }

        if (tokens.length > 1) {
            const statusCodes = parseStatusCodes(val);
            if (statusCodes.length > 0 && statusCodes.includes(statusNorm)) {
                totalScore += 30;
                highlights.status.push(val);
            }
            const probCodes = parseProblemCodes(val);
            if (probCodes.length > 0 && probCodes.includes(item.problemSelectValue)) {
                totalScore += 30;
                highlights.problema.push(val);
            }
        }

        return {
            matched: true,
            score: totalScore,
            matchedFields: Array.from(new Set(matchedFields)),
            highlightTermsByField: highlights
        };
    }

    /**
     * Evaluates full smart search state (chips[] + liveText + activeMode) against a ChamadoModel item.
     */
    function matchItem(item, smartState = {}) {
        const chips = Array.isArray(smartState.chips) ? smartState.chips : [];
        const liveText = String(smartState.liveText || '').trim();
        const activeMode = smartState.activeMode || 'auto';
        const fmt = (window.ChamadoModel && typeof window.ChamadoModel.formatLocationText === 'function')
            ? window.ChamadoModel.formatLocationText
            : (v => String(v || ''));

        const mergedHighlights = {
            protocolo: [],
            data: [],
            sla: [],
            endereco: [],
            problema: [],
            status: [],
            tecnico: []
        };
        const allMatchedFields = [];
        let totalScore = 0;

        for (const chip of chips) {
            const res = evaluateCriterion(item, chip.mode, chip.value, fmt);
            if (!res.matched) {
                return { matched: false, score: 0, matchedFields: [], highlightTermsByField: mergedHighlights };
            }
            totalScore += res.score;
            allMatchedFields.push(...res.matchedFields);
            Object.keys(mergedHighlights).forEach(k => {
                if (res.highlightTermsByField[k]?.length) {
                    mergedHighlights[k].push(...res.highlightTermsByField[k]);
                }
            });
        }

        if (liveText) {
            const resLive = evaluateCriterion(item, activeMode, liveText, fmt);
            if (!resLive.matched) {
                return { matched: false, score: 0, matchedFields: [], highlightTermsByField: mergedHighlights };
            }
            totalScore += resLive.score;
            allMatchedFields.push(...resLive.matchedFields);
            Object.keys(mergedHighlights).forEach(k => {
                if (resLive.highlightTermsByField[k]?.length) {
                    mergedHighlights[k].push(...resLive.highlightTermsByField[k]);
                }
            });
        }

        return {
            matched: true,
            score: totalScore,
            matchedFields: Array.from(new Set(allMatchedFields)),
            highlightTermsByField: mergedHighlights
        };
    }

    /**
     * Builds intelligent live autocomplete suggestions directly from in-memory chamadosList (0 egress!)
     */
    function buildSuggestions(chamadosList = [], liveText = '', activeMode = 'auto', chips = [], isManutentor = false) {
        const list = Array.isArray(chamadosList) ? chamadosList : [];
        const q = cleanStr(liveText);
        const fmt = (window.ChamadoModel && typeof window.ChamadoModel.formatLocationText === 'function')
            ? window.ChamadoModel.formatLocationText
            : (v => String(v || ''));

        const suggestions = [];
        const hasChip = (mode, val) => chips.some(c => c.mode === mode && cleanStr(c.value) === cleanStr(val));

        const statusCounts = {};
        const problemCounts = {};
        const techCounts = new Map();
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
        const weekAgo = new Date(todayStart);
        weekAgo.setDate(weekAgo.getDate() - 7);
        let hojeCount = 0;
        let semanaCount = 0;
        let atrasadasCount = 0;
        let concluidasHojeCount = 0;

        list.forEach(item => {
            const st = item.normalizedStatus || 'aberto';
            statusCounts[st] = (statusCounts[st] || 0) + 1;

            const pb = item.problemSelectValue || 'outro';
            problemCounts[pb] = (problemCounts[pb] || 0) + 1;

            if (item.dataAbertura) {
                const d = item.dataAbertura instanceof Date ? item.dataAbertura : new Date(item.dataAbertura);
                if (!isNaN(d.getTime())) {
                    if (d >= todayStart && d <= todayEnd) hojeCount++;
                    if (d >= weekAgo && d <= todayEnd) semanaCount++;
                }
            }
            if (st === 'concluida' && item.dataConclusao) {
                const dc = item.dataConclusao instanceof Date ? item.dataConclusao : new Date(item.dataConclusao);
                if (!isNaN(dc.getTime()) && dc >= todayStart && dc <= todayEnd) {
                    concluidasHojeCount++;
                }
            }
            if (typeof item.calcularSLA === 'function') {
                const sla = item.calcularSLA();
                if (sla && sla.statusSla === 'atrasado') atrasadasCount++;
            }

            const opName = String(item.operadorFinalizacao || item.operadorAbertura || '').trim();
            if (opName && opName.length >= 2) {
                const opKey = cleanStr(opName);
                if (!techCounts.has(opKey)) {
                    techCounts.set(opKey, { display: opName, count: 1 });
                } else {
                    techCounts.get(opKey).count++;
                }
            }
        });

        // Empty query -> Quick Smart Suggestions
        if (!q) {
            if (activeMode === 'auto') {
                if (concluidasHojeCount > 0 && !hasChip('auto', 'concluidas hoje')) {
                    suggestions.push({
                        type: 'chip',
                        mode: 'auto',
                        value: 'concluidas hoje',
                        label: 'Concluídas hoje',
                        sublabel: `${concluidasHojeCount} OS`,
                        icon: 'task_alt'
                    });
                }
            }
            if (activeMode === 'auto' || activeMode === 'status') {
                STATUS_CATALOG.forEach(s => {
                    if (isManutentor && (s.code === 'pendente' || s.code === 'bloqueada')) return;
                    const count = statusCounts[s.code] || 0;
                    if (count > 0 && !hasChip('status', s.label)) {
                        suggestions.push({
                            type: 'chip',
                            mode: 'status',
                            value: s.label,
                            label: s.label,
                            sublabel: `${count} OS`,
                            icon: MODES.status.icon
                        });
                    }
                });
            }
            if (activeMode === 'auto' || activeMode === 'problema') {
                PROBLEM_CATALOG.forEach(p => {
                    const count = problemCounts[p.code] || 0;
                    if (count > 0 && !hasChip('problema', p.label)) {
                        suggestions.push({
                            type: 'chip',
                            mode: 'problema',
                            value: p.label,
                            label: p.label,
                            sublabel: `${count} OS`,
                            icon: MODES.problema.icon
                        });
                    }
                });
            }
            if (activeMode === 'auto' || activeMode === 'data') {
                if (!hasChip('data', 'hoje')) {
                    suggestions.push({ type: 'chip', mode: 'data', value: 'hoje', label: 'Abertas hoje', sublabel: `${hojeCount} OS`, icon: MODES.data.icon });
                }
                if (!hasChip('data', '7d')) {
                    suggestions.push({ type: 'chip', mode: 'data', value: '7d', label: 'Últimos 7 dias', sublabel: `${semanaCount} OS`, icon: MODES.data.icon });
                }
                if (atrasadasCount > 0 && !hasChip('data', 'atrasada')) {
                    suggestions.push({ type: 'chip', mode: 'data', value: 'atrasada', label: 'SLA Atrasado', sublabel: `${atrasadasCount} OS`, icon: 'warning' });
                }
            }
            if (activeMode === 'tecnico') {
                Array.from(techCounts.values())
                    .sort((a, b) => b.count - a.count)
                    .slice(0, 6)
                    .forEach(t => {
                        if (!hasChip('tecnico', t.display)) {
                            suggestions.push({
                                type: 'chip',
                                mode: 'tecnico',
                                value: t.display,
                                label: t.display,
                                sublabel: `${t.count} OS`,
                                icon: MODES.tecnico.icon
                            });
                        }
                    });
            }
            if (activeMode === 'protocolo') {
                suggestions.push({ type: 'chip', mode: 'protocolo', value: 'P', label: 'Somente Praça (P)', sublabel: 'Prefixo P', icon: 'park' });
                suggestions.push({ type: 'chip', mode: 'protocolo', value: 'I', label: 'Somente Viária (I)', sublabel: 'Prefixo I', icon: 'alt_route' });
            }
            return suggestions.slice(0, 8);
        }

        // Composite suggestion (e.g. "concluidas hoje")
        const comp = extractCompositeClauses(liveText);
        if (activeMode === 'auto' && (comp.statusCodes.length > 0 && comp.dateSpecs.length > 0)) {
            const count = list.filter(it => evaluateCriterion(it, 'auto', liveText, fmt).matched).length;
            suggestions.push({
                type: 'chip',
                mode: 'auto',
                value: liveText.trim(),
                label: liveText.trim(),
                sublabel: `${count} OS`,
                icon: 'event_available'
            });
        }

        if (activeMode === 'auto' || activeMode === 'status') {
            STATUS_CATALOG.forEach(s => {
                if (isManutentor && (s.code === 'pendente' || s.code === 'bloqueada')) return;
                const hit = cleanStr(s.label).includes(q) || s.aliases.some(a => a.includes(q));
                if (hit && !hasChip('status', s.label)) {
                    suggestions.push({
                        type: 'chip',
                        mode: 'status',
                        value: s.label,
                        label: s.label,
                        sublabel: `${statusCounts[s.code] || 0} OS`,
                        icon: MODES.status.icon
                    });
                }
            });
        }

        if (activeMode === 'auto' || activeMode === 'problema') {
            PROBLEM_CATALOG.forEach(p => {
                const hit = cleanStr(p.label).includes(q) || p.aliases.some(a => a.includes(q));
                if (hit && !hasChip('problema', p.label)) {
                    suggestions.push({
                        type: 'chip',
                        mode: 'problema',
                        value: p.label,
                        label: p.label,
                        sublabel: `${problemCounts[p.code] || 0} OS`,
                        icon: MODES.problema.icon
                    });
                }
            });
        }

        if (activeMode === 'auto' || activeMode === 'data') {
            const parsedDate = parseDateQuery(liveText, 'abertura');
            if (parsedDate && !hasChip('data', liveText)) {
                const count = list.filter(it => parsedDate.predicate(it)).length;
                suggestions.push({
                    type: 'chip',
                    mode: 'data',
                    value: liveText.trim(),
                    label: parsedDate.label,
                    sublabel: `${count} OS`,
                    icon: MODES.data.icon
                });
            }
        }

        if (activeMode === 'auto' || activeMode === 'tecnico') {
            Array.from(techCounts.values())
                .filter(t => cleanStr(t.display).includes(q))
                .sort((a, b) => b.count - a.count)
                .slice(0, 3)
                .forEach(t => {
                    if (!hasChip('tecnico', t.display)) {
                        suggestions.push({
                            type: 'chip',
                            mode: 'tecnico',
                            value: t.display,
                            label: t.display,
                            sublabel: `${t.count} OS`,
                            icon: MODES.tecnico.icon
                        });
                    }
                });
        }

        if (activeMode === 'auto' || activeMode === 'protocolo') {
            let protAdded = 0;
            for (const item of list) {
                if (protAdded >= 4) break;
                const prot = fmt(item.protocolo);
                if (cleanStr(prot).includes(q) && !hasChip('protocolo', prot)) {
                    const addrPreview = item.isPraca
                        ? (item.pracaNome || fmt(item.endereco) || '')
                        : ((item.addressPointsIniciais && item.addressPointsIniciais[0]) || fmt(item.endereco) || '');
                    suggestions.push({
                        type: 'chip',
                        mode: 'protocolo',
                        value: prot,
                        label: prot,
                        sublabel: `${item.statusBadgeLabel}${addrPreview ? ' • ' + addrPreview.slice(0, 32) : ''}`,
                        icon: MODES.protocolo.icon
                    });
                    protAdded++;
                }
            }
        }

        if (activeMode === 'auto' || activeMode === 'plaqueta') {
            const seenPlaq = new Set();
            for (const item of list) {
                if (seenPlaq.size >= 3) break;
                const fechInfo = getFechamentosSearchInfo(item, fmt);
                const candidates = fechInfo.plaquetas.length > 0
                    ? fechInfo.plaquetas
                    : [fmt(item.plaquetaInicial), fmt(item.plaquetaFinal)];
                candidates.forEach(pl => {
                    if (pl && pl !== 'Não informada' && cleanStr(pl).includes(q) && !seenPlaq.has(pl) && !hasChip('plaqueta', pl)) {
                        seenPlaq.add(pl);
                        suggestions.push({
                            type: 'chip',
                            mode: 'plaqueta',
                            value: pl,
                            label: `Plaqueta ${pl}`,
                            sublabel: `${item.protocolo} • ${item.statusBadgeLabel}`,
                            icon: MODES.plaqueta.icon
                        });
                    }
                });
            }
        }

        if (activeMode === 'auto' || activeMode === 'endereco') {
            const addrMap = new Map();
            list.forEach(item => {
                const candidates = [];
                if (item.pracaNome) candidates.push(fmt(item.pracaNome));
                if (item.endereco) candidates.push(fmt(item.endereco).split('\n')[0]);
                if (Array.isArray(item.addressPointsIniciais)) {
                    item.addressPointsIniciais.forEach(pt => {
                        const cleanPt = String(pt || '').split(' | ')[0].trim();
                        if (cleanPt && !cleanPt.startsWith('Plaqueta:') && !cleanPt.startsWith('Coord:')) {
                            candidates.push(cleanPt);
                        }
                    });
                }
                candidates.forEach(cand => {
                    const cNorm = cleanStr(cand);
                    if (cNorm && cNorm.includes(q)) {
                        if (!addrMap.has(cNorm)) {
                            addrMap.set(cNorm, { display: cand, count: 1 });
                        } else {
                            addrMap.get(cNorm).count++;
                        }
                    }
                });
            });

            Array.from(addrMap.values())
                .sort((a, b) => b.count - a.count)
                .slice(0, 4)
                .forEach(entry => {
                    if (!hasChip('endereco', entry.display)) {
                        suggestions.push({
                            type: 'chip',
                            mode: 'endereco',
                            value: entry.display,
                            label: entry.display,
                            sublabel: `${entry.count} OS`,
                            icon: MODES.endereco.icon
                        });
                    }
                });
        }

        if (activeMode === 'material' || (activeMode === 'auto' && q.length >= 2)) {
            const matMap = new Map();
            list.forEach(item => {
                const matText = getMaterialsText(item);
                if (!matText) return;
                matText.split(/[,|;\n]+/).forEach(part => {
                    const trimmed = part.replace(/\(x\d+\)/gi, '').trim();
                    const mNorm = cleanStr(trimmed);
                    if (mNorm && mNorm.length >= 2 && mNorm.includes(q)) {
                        if (!matMap.has(mNorm)) {
                            matMap.set(mNorm, { display: trimmed, count: 1 });
                        } else {
                            matMap.get(mNorm).count++;
                        }
                    }
                });
            });

            Array.from(matMap.values())
                .sort((a, b) => b.count - a.count)
                .slice(0, activeMode === 'material' ? 6 : 3)
                .forEach(entry => {
                    if (!hasChip('material', entry.display)) {
                        suggestions.push({
                            type: 'chip',
                            mode: 'material',
                            value: entry.display,
                            label: entry.display,
                            sublabel: `${entry.count} OS`,
                            icon: MODES.material.icon
                        });
                    }
                });
        }

        return suggestions.slice(0, 8);
    }

    /**
     * Converts a calendar date query string into ISO start/end range for Supabase queries.
     */
    function parseDateIsoRange(raw) {
        const q = cleanStr(raw);
        if (!q) return null;

        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

        if (q === 'hoje') return { startIso: todayStart.toISOString(), endIso: todayEnd.toISOString() };
        if (q === 'ontem') {
            const s = new Date(todayStart); s.setDate(s.getDate() - 1);
            const e = new Date(s); e.setHours(23, 59, 59, 999);
            return { startIso: s.toISOString(), endIso: e.toISOString() };
        }
        if (q === 'anteontem') {
            const s = new Date(todayStart); s.setDate(s.getDate() - 2);
            const e = new Date(s); e.setHours(23, 59, 59, 999);
            return { startIso: s.toISOString(), endIso: e.toISOString() };
        }
        if (['7d', '7dias', '7 dias', 'semana', 'essa semana', 'ultima semana', 'ultimos 7 dias'].includes(q)) {
            const s = new Date(todayStart); s.setDate(s.getDate() - 7);
            return { startIso: s.toISOString(), endIso: todayEnd.toISOString() };
        }
        if (['30d', '30dias', '30 dias', 'mes', 'esse mes', 'ultimo mes', 'ultimos 30 dias'].includes(q)) {
            const s = new Date(todayStart); s.setDate(s.getDate() - 30);
            return { startIso: s.toISOString(), endIso: todayEnd.toISOString() };
        }

        const rangeMatch = q.match(/^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s*(?:a|ate|-|\.\.)\s*(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)$/);
        if (rangeMatch) {
            const p1 = parseDatePart(rangeMatch[1], now.getFullYear());
            const p2 = parseDatePart(rangeMatch[2], p1 ? p1.year : now.getFullYear());
            if (p1 && p2) {
                const s = new Date(p1.year, p1.month - 1, p1.day, 0, 0, 0, 0);
                const e = new Date(p2.year, p2.month - 1, p2.day, 23, 59, 59, 999);
                return { startIso: s.toISOString(), endIso: e.toISOString() };
            }
        }

        const single = parseDatePart(q);
        if (single) {
            const s = new Date(single.year, single.month - 1, single.day, 0, 0, 0, 0);
            const e = new Date(single.year, single.month - 1, single.day, 23, 59, 59, 999);
            return { startIso: s.toISOString(), endIso: e.toISOString() };
        }

        const monthYearMatch = q.match(/^(\d{1,2})\/(\d{4})$/);
        if (monthYearMatch) {
            const month = parseInt(monthYearMatch[1], 10);
            const year = parseInt(monthYearMatch[2], 10);
            if (month >= 1 && month <= 12) {
                const s = new Date(year, month - 1, 1, 0, 0, 0, 0);
                const e = new Date(year, month, 0, 23, 59, 59, 999);
                return { startIso: s.toISOString(), endIso: e.toISOString() };
            }
        }

        return null;
    }

    /**
     * Translates SmartSearchBar state into server-side parameters for fetchCompletedViariaChamadosPaged
     */
    function toRemoteFilters(smartState = {}) {
        const chips = Array.isArray(smartState.chips) ? smartState.chips : [];
        const liveText = String(smartState.liveText || '').trim();
        const activeMode = smartState.activeMode || 'auto';

        const out = {
            protocolo: '',
            protocolPrefix: '',
            plaqueta: '',
            material: '',
            problema: '',
            dataInicio: null,
            dataFim: null,
            hasClientOnlyCriteria: false
        };

        const applyOne = (mode, val) => {
            const v = String(val || '').trim();
            if (!v) return;

            if (mode === 'protocolo') {
                const up = v.toUpperCase();
                if (up === 'P' || up === 'I') out.protocolPrefix = up;
                else out.protocolo = v;
                return;
            }
            if (mode === 'plaqueta') {
                out.plaqueta = v;
                return;
            }
            if (mode === 'material') {
                out.material = v;
                return;
            }
            if (mode === 'problema') {
                const codes = parseProblemCodes(v);
                out.problema = codes.length === 1 ? codes[0] : v;
                return;
            }
            if (mode === 'data') {
                const rng = parseDateIsoRange(v);
                if (rng) {
                    out.dataInicio = rng.startIso;
                    out.dataFim = rng.endIso;
                } else {
                    out.hasClientOnlyCriteria = true;
                }
                return;
            }
            if (mode === 'status') {
                // Completed table is already Concluída; only mark client-only if another status was requested
                const codes = parseStatusCodes(v);
                if (codes.length > 0 && !codes.includes('concluida')) {
                    out.hasClientOnlyCriteria = true;
                }
                return;
            }
            if (mode === 'endereco' || mode === 'tecnico') {
                out.hasClientOnlyCriteria = true;
                return;
            }

            // mode === 'auto'
            const comp = extractCompositeClauses(v);
            if (comp.dateSpecs.length > 0) {
                const rng = parseDateIsoRange(comp.dateSpecs[0]);
                if (rng) {
                    out.dataInicio = rng.startIso;
                    out.dataFim = rng.endIso;
                }
            }
            if (comp.exclusions.length > 0 || comp.specialTags.length > 0 || comp.remainingTokens.length > 0) {
                // Check if single auto token maps cleanly to protocol / problem
                const intent = detectQueryIntent(v, 'auto');
                if (comp.exclusions.length === 0 && comp.specialTags.length === 0 && comp.dateSpecs.length === 0 && comp.statusCodes.length === 0) {
                    if (intent.detectedMode === 'protocolo' && !intent.isAmbiguousProtocolOrPlaqueta) {
                        const up = v.toUpperCase();
                        if (up === 'P' || up === 'I') out.protocolPrefix = up;
                        else out.protocolo = v;
                        return;
                    }
                    if (intent.detectedMode === 'problema') {
                        const codes = parseProblemCodes(v);
                        if (codes.length === 1) {
                            out.problema = codes[0];
                            return;
                        }
                    }
                }
                out.hasClientOnlyCriteria = true;
            }
        };

        chips.forEach(c => applyOne(c.mode, c.value));
        if (liveText) applyOne(activeMode, liveText);

        return out;
    }

    /**
     * Matcher for Medição Tab 1: Consolidado por Material (matItem from MedicaoController.calcularMedicaoMensal)
     */
    function matchMedicaoMaterialItem(matItem, smartState = {}) {
        const chips = Array.isArray(smartState.chips) ? smartState.chips : [];
        const liveText = String(smartState.liveText || '').trim();
        const activeMode = smartState.activeMode || 'auto';

        const hl = { descricao: [], marca: [], protocolos: [], glosa: [] };
        if (!matItem) return { matched: false, highlightTerms: hl };

        const descNorm = cleanStr(matItem.descricao);
        const marcaNorm = cleanStr(matItem.marca);
        const unidNorm = cleanStr(matItem.unidade);
        const catNorm = cleanStr(matItem.categoria);
        const protocols = Array.from(matItem.protocolosSet || []);
        const faixasKeys = Object.keys(matItem.qtdPorFaixaGlosa || {}).map(k => cleanStr(k));
        const isMaoDeObra = unidNorm === 'h' || descNorm.includes('eletricista') || marcaNorm.includes('mao de obra');

        const evalGlosaQuery = (q) => {
            if (q === 'com glosa' || q === 'com_glosa' || q === 'glosa') return Number(matItem.valorTotalGlosa || 0) > 0;
            if (q === 'sem glosa' || q === 'sem_glosa' || q === 'conforme') return Number(matItem.valorTotalGlosa || 0) === 0;
            if (q === 'glosa total' || q === '100%') {
                return Number(matItem.valorTotalComBdi || 0) > 0 && Number(matItem.valorTotalGlosa || 0) >= Number(matItem.valorTotalComBdi || 0);
            }
            return faixasKeys.some(fk => fk.includes(q));
        };

        const evalOne = (mode, rawVal) => {
            const val = String(rawVal || '').trim();
            if (!val) return true;
            const q = cleanStr(val);

            if (mode === 'material') {
                if (descNorm.includes(q)) { hl.descricao.push(val); return true; }
                return false;
            }
            if (mode === 'marca') {
                if (marcaNorm.includes(q)) { hl.marca.push(val); return true; }
                return false;
            }
            if (mode === 'protocolo') {
                const parts = val.split(/[\s,;]+/).map(t => t.trim()).filter(Boolean);
                let anyHit = false;
                for (const part of parts) {
                    const pq = cleanStr(part);
                    const hit = protocols.some(p => {
                        const pNorm = cleanStr(p);
                        if (pq === 'p' || pq === 'i') return pNorm.startsWith(pq);
                        return pNorm.includes(pq);
                    });
                    if (hit) { anyHit = true; hl.protocolos.push(part); }
                }
                return anyHit;
            }
            if (mode === 'glosa') {
                if (evalGlosaQuery(q)) { hl.glosa.push(val); return true; }
                return false;
            }

            // mode === 'auto' or other fallback
            const comp = extractCompositeClauses(val);
            for (const tag of comp.specialTags) {
                if (tag.id === 'com_glosa' && !(Number(matItem.valorTotalGlosa || 0) > 0)) return false;
                if (tag.id === 'sem_glosa' && !(Number(matItem.valorTotalGlosa || 0) === 0)) return false;
                if (tag.id === 'mao_de_obra' && !isMaoDeObra) return false;
                if (tag.id === 'apenas_material' && isMaoDeObra) return false;
                if (tag.id === 'praca' && !protocols.some(p => cleanStr(p).startsWith('p'))) return false;
                if (tag.id === 'viaria' && !protocols.some(p => cleanStr(p).startsWith('i'))) return false;
                if (tag.id === 'glosa_total' && !evalGlosaQuery('100%')) return false;
            }

            for (const excl of comp.exclusions) {
                if (excl === 'praca' && protocols.every(p => cleanStr(p).startsWith('p'))) return false;
                if ((excl === 'eletricista' || excl === 'horas' || excl === 'maodeobra') && isMaoDeObra) return false;
                if (descNorm.includes(excl) || marcaNorm.includes(excl)) return false;
            }

            const tokens = (comp.remainingTokens.length > 0 || comp.specialTags.length > 0 || comp.exclusions.length > 0)
                ? comp.remainingTokens
                : q.split(/[\s,;]+/).filter(Boolean);

            const multiProt = parseMultiProtocolTokens(tokens);
            if (multiProt) {
                let anyHit = false;
                for (const pq of multiProt) {
                    if (protocols.some(p => cleanStr(p).includes(pq))) { anyHit = true; hl.protocolos.push(pq); }
                }
                return anyHit;
            }

            for (const tok of tokens) {
                let hit = false;
                if (descNorm.includes(tok)) { hit = true; hl.descricao.push(tok); }
                if (marcaNorm.includes(tok)) { hit = true; hl.marca.push(tok); }
                if (unidNorm === tok || catNorm.includes(tok)) { hit = true; }
                if (protocols.some(p => cleanStr(p).includes(tok))) { hit = true; hl.protocolos.push(tok); }
                if (faixasKeys.some(fk => fk.includes(tok))) { hit = true; hl.glosa.push(tok); }
                if (!hit) return false;
            }
            return true;
        };

        for (const c of chips) {
            if (!evalOne(c.mode, c.value)) return { matched: false, highlightTerms: hl };
        }
        if (liveText) {
            if (!evalOne(activeMode, liveText)) return { matched: false, highlightTerms: hl };
        }
        return { matched: true, highlightTerms: hl };
    }

    /**
     * Matcher for Medição Tab 2: Detalhado por OS (protItem from calcularMedicaoPorProtocolo)
     */
    function matchMedicaoProtocoloItem(protItem, smartState = {}) {
        const chips = Array.isArray(smartState.chips) ? smartState.chips : [];
        const liveText = String(smartState.liveText || '').trim();
        const activeMode = smartState.activeMode || 'auto';

        const hl = { protocolo: [], endereco: [], tecnico: [], materiais: [], problema: [] };
        if (!protItem) return { matched: false, highlightTerms: hl };

        const protNorm = cleanStr(protItem.protocolo);
        const endNorm = cleanStr(protItem.endereco);
        const ptsNorm = Array.isArray(protItem.points) ? protItem.points.map(p => cleanStr(p)) : [];
        const tecNorm = cleanStr(protItem.tecnico);
        const probNorm = cleanStr(protItem.problema);
        const mats = Array.isArray(protItem.materiais) ? protItem.materiais : [];
        const hasMaoDeObra = mats.some(m => m.isMaoDeObra);
        const chamado = protItem.chamado || null;
        const isPraca = Boolean(protItem.isPraca) || Boolean(protNorm.startsWith('p') && !protNorm.startsWith('ip'));
        const perc = Number(protItem.percentualGlosa || 0);
        const infracoes = Array.isArray(protItem.infracoes) ? protItem.infracoes : [];
        const infText = cleanStr(infracoes.map(i => `${i.artigoTR || ''} ${i.detalhe || ''} ${i.regraId || ''}`).join(' '));
        const hasAnistiada = infracoes.some(i => Boolean(i.anistiado));

        const evalGlosaQuery = (q) => {
            if (q === 'com glosa' || q === 'com_glosa' || q === 'glosa') return perc > 0;
            if (q === 'sem glosa' || q === 'sem_glosa' || q === 'conforme') return perc === 0;
            if (q === 'glosa total' || q === '100%') return perc >= 100;
            if (q === 'anistiada' || q === 'anistia') return hasAnistiada;
            return infText.includes(q);
        };

        const evalOne = (mode, rawVal) => {
            const val = String(rawVal || '').trim();
            if (!val) return true;
            const q = cleanStr(val);

            if (mode === 'material') {
                const hit = mats.some(m => cleanStr(`${m.marca} ${m.descricao}`).includes(q));
                if (hit) hl.materiais.push(val);
                return hit;
            }
            if (mode === 'marca') {
                const hit = mats.some(m => cleanStr(m.marca).includes(q));
                if (hit) hl.materiais.push(val);
                return hit;
            }
            if (mode === 'tecnico') {
                if (tecNorm.includes(q)) { hl.tecnico.push(val); return true; }
                return false;
            }
            if (mode === 'protocolo') {
                const parts = val.split(/[\s,;]+/).map(t => t.trim()).filter(Boolean);
                let anyHit = false;
                for (const part of parts) {
                    const pq = cleanStr(part);
                    const hit = (pq === 'p' || pq === 'i') ? protNorm.startsWith(pq) : protNorm.includes(pq);
                    if (hit) { anyHit = true; hl.protocolo.push(part); }
                }
                return anyHit;
            }
            if (mode === 'endereco') {
                const hit = endNorm.includes(q) || ptsNorm.some(p => p.includes(q));
                if (hit) hl.endereco.push(val);
                return hit;
            }
            if (mode === 'problema') {
                if (probNorm.includes(q)) { hl.problema.push(val); return true; }
                return chamado ? evaluateCriterion(chamado, 'problema', val, v => String(v || '')).matched : false;
            }
            if (mode === 'glosa') {
                return evalGlosaQuery(q);
            }
            if (mode === 'data' || mode === 'status' || mode === 'plaqueta') {
                return evaluateCriterion(chamado || protItem, mode, val, v => String(v || '')).matched;
            }

            // mode === 'auto'
            const comp = extractCompositeClauses(val);
            for (const tag of comp.specialTags) {
                if (tag.id === 'com_glosa' && !(perc > 0)) return false;
                if (tag.id === 'sem_glosa' && !(perc === 0)) return false;
                if (tag.id === 'glosa_total' && !(perc >= 100)) return false;
                if (tag.id === 'anistiada' && !hasAnistiada) return false;
                if (tag.id === 'mao_de_obra' && !hasMaoDeObra) return false;
                if (tag.id === 'apenas_material' && !mats.some(m => !m.isMaoDeObra)) return false;
                if (tag.id === 'praca' && !isPraca) return false;
                if (tag.id === 'viaria' && isPraca) return false;
                if (tag.id === 'emergencial' && (!chamado || !chamado.isDireto)) return false;
            }
            for (const ds of comp.dateSpecs) {
                const parsedDate = parseDateQuery(ds, comp.dateField === 'conclusao' ? 'conclusao' : 'abertura');
                if (parsedDate && !parsedDate.predicate(chamado || protItem)) return false;
            }
            for (const excl of comp.exclusions) {
                if (excl === 'praca' && isPraca) return false;
                if (excl === 'glosa' && perc > 0) return false;
                if (protNorm.includes(excl) || endNorm.includes(excl) || tecNorm.includes(excl) || infText.includes(excl)) return false;
                if (mats.some(m => cleanStr(`${m.marca} ${m.descricao}`).includes(excl))) return false;
            }

            const tokens = (comp.remainingTokens.length > 0 || comp.specialTags.length > 0 || comp.exclusions.length > 0 || comp.dateSpecs.length > 0)
                ? comp.remainingTokens
                : q.split(/\s+/).filter(Boolean);

            for (const tok of tokens) {
                let hit = false;
                if (protNorm.includes(tok)) { hit = true; hl.protocolo.push(tok); }
                if (endNorm.includes(tok) || ptsNorm.some(p => p.includes(tok))) { hit = true; hl.endereco.push(tok); }
                if (tecNorm.includes(tok)) { hit = true; hl.tecnico.push(tok); }
                if (probNorm.includes(tok)) { hit = true; hl.problema.push(tok); }
                if (infText.includes(tok)) { hit = true; }
                if (mats.some(m => cleanStr(`${m.marca} ${m.descricao}`).includes(tok))) { hit = true; hl.materiais.push(tok); }
                if (!hit && chamado && evaluateCriterion(chamado, 'auto', tok, v => String(v || '')).matched) hit = true;
                if (!hit) return false;
            }
            return true;
        };

        for (const c of chips) {
            if (!evalOne(c.mode, c.value)) return { matched: false, highlightTerms: hl };
        }
        if (liveText) {
            if (!evalOne(activeMode, liveText)) return { matched: false, highlightTerms: hl };
        }
        return { matched: true, highlightTerms: hl };
    }

    /**
     * Matcher for Medição Tab 3: Serviços & Glosas TR (item from dadosMedicaoAtual.itens)
     */
    function matchMedicaoGlosaItem(glosaItem, smartState = {}) {
        const chips = Array.isArray(smartState.chips) ? smartState.chips : [];
        const liveText = String(smartState.liveText || '').trim();
        const activeMode = smartState.activeMode || 'auto';

        const hl = { protocolo: [], operador: [], endereco: [], problema: [], glosa: [] };
        if (!glosaItem) return { matched: false, highlightTerms: hl };

        const protNorm = cleanStr(glosaItem.protocolo);
        const tipoNorm = cleanStr(glosaItem.tipo);
        const opNorm = cleanStr(glosaItem.operador);
        const endNorm = cleanStr(glosaItem.endereco);
        const probNorm = cleanStr(glosaItem.problema);
        const perc = Number(glosaItem.percentualGlosa || 0);
        const infracoes = Array.isArray(glosaItem.infracoes) ? glosaItem.infracoes : [];
        const infText = cleanStr(infracoes.map(i => `${i.artigoTR || ''} ${i.detalhe || ''} ${i.regraId || ''}`).join(' '));
        const hasAnistiada = infracoes.some(i => Boolean(i.anistiado));
        const matsText = cleanStr((glosaItem.matsDaOS || []).map(m => `${m.marca || ''} ${m.descricao || ''}`).join(' '));
        const isPraca = Boolean(protNorm.startsWith('p') && !protNorm.startsWith('ip')) || tipoNorm.includes('praca');

        const evalGlosaQuery = (q) => {
            if (q === 'com glosa' || q === 'com_glosa' || q === 'glosa') return perc > 0;
            if (q === 'sem glosa' || q === 'sem_glosa' || q === 'conforme') return perc === 0;
            if (q === 'glosa total' || q === '100%') return perc >= 100;
            if (q === 'anistiada' || q === 'anistia') return hasAnistiada;
            return infText.includes(q);
        };

        const evalOne = (mode, rawVal) => {
            const val = String(rawVal || '').trim();
            if (!val) return true;
            const q = cleanStr(val);

            if (mode === 'protocolo') {
                const parts = val.split(/[\s,;]+/).map(t => t.trim()).filter(Boolean);
                let anyHit = false;
                for (const part of parts) {
                    const pq = cleanStr(part);
                    const hit = (pq === 'p' || pq === 'i') ? protNorm.startsWith(pq) : (protNorm.includes(pq) || tipoNorm.includes(pq));
                    if (hit) { anyHit = true; hl.protocolo.push(part); }
                }
                return anyHit;
            }
            if (mode === 'tecnico') {
                if (opNorm.includes(q)) { hl.operador.push(val); return true; }
                return false;
            }
            if (mode === 'endereco') {
                if (endNorm.includes(q)) { hl.endereco.push(val); return true; }
                return false;
            }
            if (mode === 'problema') {
                if (probNorm.includes(q)) { hl.problema.push(val); return true; }
                return false;
            }
            if (mode === 'material' || mode === 'marca') {
                return matsText.includes(q);
            }
            if (mode === 'glosa') {
                if (evalGlosaQuery(q)) { hl.glosa.push(val); return true; }
                return false;
            }
            if (mode === 'data') {
                const parsedDate = parseDateQuery(val, 'conclusao');
                if (parsedDate) return parsedDate.predicate({ dataAbertura: glosaItem.dataAbertura, dataConclusao: glosaItem.dataConclusao });
                return false;
            }

            // mode === 'auto'
            const comp = extractCompositeClauses(val);
            for (const tag of comp.specialTags) {
                if (tag.id === 'com_glosa' && !(perc > 0)) return false;
                if (tag.id === 'sem_glosa' && !(perc === 0)) return false;
                if (tag.id === 'glosa_total' && !(perc >= 100)) return false;
                if (tag.id === 'anistiada' && !hasAnistiada) return false;
                if (tag.id === 'praca' && !isPraca) return false;
                if (tag.id === 'viaria' && isPraca) return false;
                if (tag.id === 'mao_de_obra' && !matsText.includes('eletricista')) return false;
                if (tag.id === 'emergencial' && (!glosaItem.chamado || !glosaItem.chamado.isDireto)) return false;
            }
            for (const ds of comp.dateSpecs) {
                const parsedDate = parseDateQuery(ds, 'conclusao');
                if (parsedDate && !parsedDate.predicate({ dataAbertura: glosaItem.dataAbertura, dataConclusao: glosaItem.dataConclusao })) return false;
            }
            for (const excl of comp.exclusions) {
                if (excl === 'praca' && isPraca) return false;
                if (excl === 'glosa' && perc > 0) return false;
                if (protNorm.includes(excl) || opNorm.includes(excl) || endNorm.includes(excl) || probNorm.includes(excl) || infText.includes(excl)) return false;
            }

            const tokens = (comp.remainingTokens.length > 0 || comp.specialTags.length > 0 || comp.exclusions.length > 0 || comp.dateSpecs.length > 0)
                ? comp.remainingTokens
                : q.split(/\s+/).filter(Boolean);

            for (const tok of tokens) {
                let hit = false;
                if (protNorm.includes(tok) || tipoNorm.includes(tok)) { hit = true; hl.protocolo.push(tok); }
                if (opNorm.includes(tok)) { hit = true; hl.operador.push(tok); }
                if (endNorm.includes(tok)) { hit = true; hl.endereco.push(tok); }
                if (probNorm.includes(tok)) { hit = true; hl.problema.push(tok); }
                if (infText.includes(tok)) { hit = true; hl.glosa.push(tok); }
                if (matsText.includes(tok)) { hit = true; }
                if (!hit) return false;
            }
            return true;
        };

        for (const c of chips) {
            if (!evalOne(c.mode, c.value)) return { matched: false, highlightTerms: hl };
        }
        if (liveText) {
            if (!evalOne(activeMode, liveText)) return { matched: false, highlightTerms: hl };
        }
        return { matched: true, highlightTerms: hl };
    }

    /**
     * Parses Smart Search state into structured filters for Controle-Plaquetas (all 3 tabs & Supabase queries)
     */
    function parsePlaquetaSmartState(smartState = {}) {
        const chips = Array.isArray(smartState.chips) ? smartState.chips : [];
        const liveText = String(smartState.liveText || '').trim();
        const activeMode = smartState.activeMode || 'auto';

        const spec = {
            isActive: chips.length > 0 || liveText.length > 0,
            identificacoes: [],
            empresas: [],
            materiais: [],
            marcas: [],
            observacoes: [],
            osList: [],
            tecnicos: [],
            ativoFilter: null,   // 'ativas' | 'inativas' | null
            coordsFilter: null,  // 'sem' | null
            lumFilter: null,     // 'has' | 'no' | null
            releFilter: null,    // 'has' | 'no' | null
            duplicadoOnly: false,
            hasObsOnly: false,
            novaPlaquetaOnly: false,
            conflitoOnly: false,
            desvioFilter: null,  // 'alto' | 'baixo' | null
            dateSpecs: [],
            exclusions: [],
            autoTokens: [],
            hl: { identificacao: [], empresa: [], observacao: [], material: [], protocolo: [], operador: [] }
        };

        const addClause = (mode, rawVal) => {
            const val = String(rawVal || '').trim();
            if (!val) return;
            const q = cleanStr(val);

            if (mode === 'plaqueta') {
                val.split(/[\s,;]+/).map(t => t.trim()).filter(Boolean).forEach(t => {
                    spec.identificacoes.push(t);
                    spec.hl.identificacao.push(t);
                });
                return;
            }
            if (mode === 'empresa') {
                spec.empresas.push(val);
                spec.hl.empresa.push(val);
                return;
            }
            if (mode === 'material') {
                spec.materiais.push(val);
                spec.hl.material.push(val);
                return;
            }
            if (mode === 'marca') {
                spec.marcas.push(val);
                spec.hl.material.push(val);
                return;
            }
            if (mode === 'observacao') {
                spec.observacoes.push(val);
                spec.hl.observacao.push(val);
                return;
            }
            if (mode === 'protocolo') {
                spec.osList.push(val);
                spec.hl.protocolo.push(val);
                return;
            }
            if (mode === 'tecnico') {
                spec.tecnicos.push(val);
                spec.hl.operador.push(val);
                return;
            }
            if (mode === 'data') {
                spec.dateSpecs.push(val);
                return;
            }
            if (mode === 'status') {
                if (q.includes('inativ') || q.includes('desativ')) spec.ativoFilter = 'inativas';
                else if (q.includes('ativ')) spec.ativoFilter = 'ativas';
                if (q.includes('duplic')) spec.duplicadoOnly = true;
                if (q.includes('sem coord')) spec.coordsFilter = 'sem';
                if (q.includes('sem lum')) spec.lumFilter = 'no';
                if (q.includes('com lum')) spec.lumFilter = 'has';
                if (q.includes('sem rele')) spec.releFilter = 'no';
                if (q.includes('com rele')) spec.releFilter = 'has';
                if (q.includes('conflit')) spec.conflitoOnly = true;
                if (q.includes('nova')) spec.novaPlaquetaOnly = true;
                return;
            }

            // mode === 'auto'
            const comp = extractCompositeClauses(val);
            comp.exclusions.forEach(ex => spec.exclusions.push(ex));
            comp.dateSpecs.forEach(ds => spec.dateSpecs.push(ds));
            comp.specialTags.forEach(tag => {
                if (tag.id === 'plaqueta_ativa') spec.ativoFilter = 'ativas';
                else if (tag.id === 'plaqueta_inativa') spec.ativoFilter = 'inativas';
                else if (tag.id === 'sem_coordenadas') spec.coordsFilter = 'sem';
                else if (tag.id === 'sem_luminaria') spec.lumFilter = 'no';
                else if (tag.id === 'com_luminaria') spec.lumFilter = 'has';
                else if (tag.id === 'sem_rele') spec.releFilter = 'no';
                else if (tag.id === 'com_rele') spec.releFilter = 'has';
                else if (tag.id === 'com_obs') spec.hasObsOnly = true;
                else if (tag.id === 'duplicado' || tag.id === 'duplicata') spec.duplicadoOnly = true;
                else if (tag.id === 'nova_plaqueta') spec.novaPlaquetaOnly = true;
                else if (tag.id === 'conflito_poste') spec.conflitoOnly = true;
                else if (tag.id === 'desvio_alto') spec.desvioFilter = 'alto';
                else if (tag.id === 'desvio_baixo') spec.desvioFilter = 'baixo';
                else spec.autoTokens.push(tag.id);
            });

            const toks = (comp.remainingTokens.length > 0 || comp.specialTags.length > 0 || comp.exclusions.length > 0 || comp.dateSpecs.length > 0)
                ? comp.remainingTokens
                : val.split(/[\s,;]+/).map(t => t.trim()).filter(Boolean);

            toks.forEach(tok => {
                spec.autoTokens.push(tok);
                spec.hl.identificacao.push(tok);
                spec.hl.empresa.push(tok);
                spec.hl.observacao.push(tok);
                spec.hl.material.push(tok);
                spec.hl.protocolo.push(tok);
                spec.hl.operador.push(tok);
            });
        };

        chips.forEach(c => addClause(c.mode, c.value));
        if (liveText) addClause(activeMode, liveText);

        return spec;
    }

    /**
     * Client-side refinement & highlighting for Tab 1: Cadastro de Plaquetas
     */
    function matchPlaquetaCadastroRow(plq, smartState = {}) {
        const spec = parsePlaquetaSmartState(smartState);
        if (!spec.isActive) return { matched: true, highlightTerms: spec.hl };

        const idNorm = cleanStr(plq.identificacao);
        const empNorm = cleanStr(plq.empresa);
        const obsNorm = cleanStr(plq.observacao);
        const matNorm = cleanStr(`${plq.potencia_luminaria || ''} ${plq.marca_luminaria || ''} ${plq.marca_rele || ''}`);
        const osNorm = cleanStr(plq.ultima_os_manutencao);
        const allNorm = `${idNorm} ${empNorm} ${obsNorm} ${matNorm} ${osNorm}`;

        if (spec.ativoFilter === 'ativas' && plq.ativo === false) return { matched: false, highlightTerms: spec.hl };
        if (spec.ativoFilter === 'inativas' && plq.ativo !== false) return { matched: false, highlightTerms: spec.hl };
        if (spec.coordsFilter === 'sem' && plq.hasCoords) return { matched: false, highlightTerms: spec.hl };
        if (spec.lumFilter === 'no' && plq.potencia_luminaria) return { matched: false, highlightTerms: spec.hl };
        if (spec.lumFilter === 'has' && !plq.potencia_luminaria) return { matched: false, highlightTerms: spec.hl };
        if (spec.releFilter === 'no' && plq.marca_rele) return { matched: false, highlightTerms: spec.hl };
        if (spec.releFilter === 'has' && !plq.marca_rele) return { matched: false, highlightTerms: spec.hl };
        if (spec.duplicadoOnly && !obsNorm.includes('duplicad')) return { matched: false, highlightTerms: spec.hl };
        if (spec.hasObsOnly && !obsNorm) return { matched: false, highlightTerms: spec.hl };

        for (const excl of spec.exclusions) {
            if ((excl === 'inativa' || excl === 'desativada') && plq.ativo === false) return { matched: false, highlightTerms: spec.hl };
            if ((excl === 'duplicado' || excl === 'duplicada') && obsNorm.includes('duplicad')) return { matched: false, highlightTerms: spec.hl };
            if (allNorm.includes(excl)) return { matched: false, highlightTerms: spec.hl };
        }

        if (spec.identificacoes.length > 0) {
            const hit = spec.identificacoes.some(id => idNorm.includes(cleanStr(id)));
            if (!hit) return { matched: false, highlightTerms: spec.hl };
        }
        for (const emp of spec.empresas) {
            if (!empNorm.includes(cleanStr(emp))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const mat of [...spec.materiais, ...spec.marcas]) {
            if (!matNorm.includes(cleanStr(mat))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const obs of spec.observacoes) {
            if (!obsNorm.includes(cleanStr(obs))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const osNum of spec.osList) {
            if (!osNorm.includes(cleanStr(osNum))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const ds of spec.dateSpecs) {
            const parsed = parseDateQuery(ds, 'abertura');
            const refDt = plq.data_troca_luminaria || plq.data_troca_rele || plq.raw?.['Quando foi colocado?'];
            if (parsed && !parsed.predicate({ dataAbertura: refDt, dataConclusao: refDt })) {
                return { matched: false, highlightTerms: spec.hl };
            }
        }

        // Multiple plaqueta tokens in autoTokens (e.g. C0012 C0013) match OR if all look like plaqueta codes
        const autoClean = spec.autoTokens.map(cleanStr).filter(Boolean);
        const looksLikeMultiPlaq = autoClean.length > 1 && autoClean.every(t => /^[a-z]?\d{2,}/.test(t) && !/^\d+w$/.test(t));
        if (looksLikeMultiPlaq) {
            if (!autoClean.some(t => idNorm.includes(t))) return { matched: false, highlightTerms: spec.hl };
        } else {
            for (const tok of autoClean) {
                if (!allNorm.includes(tok)) return { matched: false, highlightTerms: spec.hl };
            }
        }

        return { matched: true, highlightTerms: spec.hl };
    }

    /**
     * Matcher for Tab 2 of Controle-Plaquetas: Aprovação de Coordenadas de OS (filaAprovacaoCache)
     */
    function matchPlaquetaAprovacaoItem(item, smartState = {}) {
        const spec = parsePlaquetaSmartState(smartState);
        if (!spec.isActive) return { matched: true, highlightTerms: spec.hl };
        if (!item) return { matched: false, highlightTerms: spec.hl };

        const protNorm = cleanStr(item.protocolo);
        const plaqNorm = cleanStr(item.plaquetaId);
        const postePlaqs = Array.isArray(item.plaquetasDoPosteAtual) ? cleanStr(item.plaquetasDoPosteAtual.join(' ')) : cleanStr(item.postePlaquetaVinculada);
        const opNorm = cleanStr(item.operador);
        const motivosNorm = cleanStr((item.motivosAprovacao || []).map(m => `${m.titulo || ''} ${m.descricao || ''}`).join(' '));
        const posteNorm = item.posteIdSelecionado ? `poste ${item.posteIdSelecionado} #${item.posteIdSelecionado}` : '';
        const allNorm = `${protNorm} ${plaqNorm} ${postePlaqs} ${opNorm} ${motivosNorm} ${posteNorm}`;

        if (spec.novaPlaquetaOnly && !item.isNovaPlaqueta) return { matched: false, highlightTerms: spec.hl };
        if (spec.conflitoOnly && !item.temConflitoPosteOcupado && !item.temConflitoPosteMigrado) return { matched: false, highlightTerms: spec.hl };
        if (spec.duplicadoOnly && !item.temDuplicatasBanco) return { matched: false, highlightTerms: spec.hl };
        if (spec.desvioFilter === 'alto' && (item.isNovaPlaqueta || !(Number(item.distanciaMetros || 0) > 50))) return { matched: false, highlightTerms: spec.hl };
        if (spec.desvioFilter === 'baixo' && (item.isNovaPlaqueta || Number(item.distanciaMetros || 0) > 15)) return { matched: false, highlightTerms: spec.hl };

        for (const excl of spec.exclusions) {
            if (excl === 'conflito' && (item.temConflitoPosteOcupado || item.temConflitoPosteMigrado)) return { matched: false, highlightTerms: spec.hl };
            if (excl === 'duplicata' && item.temDuplicatasBanco) return { matched: false, highlightTerms: spec.hl };
            if (allNorm.includes(excl)) return { matched: false, highlightTerms: spec.hl };
        }

        if (spec.identificacoes.length > 0) {
            const hit = spec.identificacoes.some(id => {
                const q = cleanStr(id);
                return plaqNorm.includes(q) || postePlaqs.includes(q);
            });
            if (!hit) return { matched: false, highlightTerms: spec.hl };
        }
        for (const osNum of spec.osList) {
            if (!protNorm.includes(cleanStr(osNum))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const tec of spec.tecnicos) {
            if (!opNorm.includes(cleanStr(tec))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const obs of spec.observacoes) {
            if (!motivosNorm.includes(cleanStr(obs))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const ds of spec.dateSpecs) {
            const parsed = parseDateQuery(ds, 'conclusao');
            if (parsed && !parsed.predicate({ dataAbertura: item.dataFechamento, dataConclusao: item.dataFechamento })) {
                return { matched: false, highlightTerms: spec.hl };
            }
        }

        const autoClean = spec.autoTokens.map(cleanStr).filter(Boolean);
        const looksLikeMultiPlaq = autoClean.length > 1 && autoClean.every(t => /^[a-z]?\d{2,}/.test(t));
        if (looksLikeMultiPlaq) {
            if (!autoClean.some(t => plaqNorm.includes(t) || protNorm.includes(t))) return { matched: false, highlightTerms: spec.hl };
        } else {
            for (const tok of autoClean) {
                if (!allNorm.includes(tok)) return { matched: false, highlightTerms: spec.hl };
            }
        }

        return { matched: true, highlightTerms: spec.hl };
    }

    /**
     * Matcher for Tab 3 of Controle-Plaquetas: Histórico de Alterações (histCache)
     */
    function matchPlaquetaHistoricoItem(item, smartState = {}) {
        const spec = parsePlaquetaSmartState(smartState);
        if (!spec.isActive) return { matched: true, highlightTerms: spec.hl };
        if (!item) return { matched: false, highlightTerms: spec.hl };

        const plaqNorm = cleanStr(item.identificacao);
        const osNorm = cleanStr(item.numero_os);
        const userNorm = cleanStr(item.usuario);
        const obsNorm = cleanStr(item.observacao);
        const origNorm = cleanStr(item.origem);
        const allNorm = `${plaqNorm} ${osNorm} ${userNorm} ${obsNorm} ${origNorm}`;

        for (const excl of spec.exclusions) {
            if (allNorm.includes(excl)) return { matched: false, highlightTerms: spec.hl };
        }
        if (spec.identificacoes.length > 0 && !spec.identificacoes.some(id => plaqNorm.includes(cleanStr(id)))) {
            return { matched: false, highlightTerms: spec.hl };
        }
        for (const osNum of spec.osList) {
            if (!osNorm.includes(cleanStr(osNum))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const tec of spec.tecnicos) {
            if (!userNorm.includes(cleanStr(tec))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const obs of spec.observacoes) {
            if (!obsNorm.includes(cleanStr(obs))) return { matched: false, highlightTerms: spec.hl };
        }
        for (const ds of spec.dateSpecs) {
            const parsed = parseDateQuery(ds, 'abertura');
            if (parsed && !parsed.predicate({ dataAbertura: item.created_at, dataConclusao: item.created_at })) {
                return { matched: false, highlightTerms: spec.hl };
            }
        }
        for (const tok of spec.autoTokens.map(cleanStr).filter(Boolean)) {
            if (!allNorm.includes(tok)) return { matched: false, highlightTerms: spec.hl };
        }

        return { matched: true, highlightTerms: spec.hl };
    }

    /**
     * Matcher for Fotos.html (photo cards from FotosController.photosList)
     */
    function matchFotoItem(photo, smartState = {}) {
        const chips = Array.isArray(smartState.chips) ? smartState.chips : [];
        const liveText = String(smartState.liveText || '').trim();
        const activeMode = smartState.activeMode || 'auto';

        const hl = { protocolo: [], endereco: [], plaqueta: [], tecnico: [], titulo: [], problema: [] };
        if (!photo) return { matched: false, highlightTerms: hl };

        const protNorm = cleanStr(photo.protocolo);
        const plaqNorm = cleanStr(photo.plaqueta);
        const endNorm = cleanStr(photo.endereco);
        const tecNorm = cleanStr(photo.tecnico);
        const titNorm = cleanStr(photo.titulo);
        const catNorm = cleanStr(photo.categoria);
        const catLabelNorm = cleanStr(photo.categoriaLabel);
        const origNorm = cleanStr(photo.origem);
        const estNorm = cleanStr(photo.estagio);
        const statusNorm = cleanStr(`${photo.status || ''} ${photo.normalizedStatus || ''}`);
        const chamado = photo.chamado || null;
        const matNorm = chamado ? cleanStr(getMaterialsText(chamado)) : '';
        const allNorm = `${protNorm} ${plaqNorm} ${endNorm} ${tecNorm} ${titNorm} ${catNorm} ${catLabelNorm} ${origNorm} ${estNorm} ${matNorm}`;

        const evalOne = (mode, rawVal) => {
            const val = String(rawVal || '').trim();
            if (!val) return true;
            const q = cleanStr(val);

            if (mode === 'protocolo') {
                const parts = val.split(/[\s,;]+/).map(t => t.trim()).filter(Boolean);
                let anyHit = false;
                for (const part of parts) {
                    const pq = cleanStr(part);
                    const hit = (pq === 'p' || pq === 'i') ? protNorm.startsWith(pq) : protNorm.includes(pq);
                    if (hit) { anyHit = true; hl.protocolo.push(part); }
                }
                return anyHit;
            }
            if (mode === 'plaqueta') {
                const fechPlaqs = chamado ? getFechamentosSearchInfo(chamado).plaquetas.join(' ') : '';
                const chPlaqs = chamado ? cleanStr(`${chamado.plaquetaInicial || ''} ${chamado.plaquetaFinal || ''} ${fechPlaqs}`) : '';
                if (plaqNorm.includes(q) || chPlaqs.includes(q)) {
                    hl.plaqueta.push(val);
                    return true;
                }
                return false;
            }
            if (mode === 'endereco') {
                if (endNorm.includes(q) || (chamado && evaluateCriterion(chamado, 'endereco', val, v => String(v || '')).matched)) {
                    hl.endereco.push(val);
                    return true;
                }
                return false;
            }
            if (mode === 'tecnico') {
                if (tecNorm.includes(q) || (chamado && evaluateCriterion(chamado, 'tecnico', val, v => String(v || '')).matched)) {
                    hl.tecnico.push(val);
                    return true;
                }
                return false;
            }
            if (mode === 'problema') {
                if (titNorm.includes(q) || catLabelNorm.includes(q) || (chamado && evaluateCriterion(chamado, 'problema', val, v => String(v || '')).matched)) {
                    hl.titulo.push(val);
                    return true;
                }
                return false;
            }
            if (mode === 'material') {
                return matNorm.includes(q) || titNorm.includes(q);
            }
            if (mode === 'data') {
                const parsed = parseDateQuery(val, 'abertura');
                if (parsed) {
                    const fakeItem = { dataAbertura: photo.data, dataConclusao: photo.data };
                    return parsed.predicate(chamado || fakeItem);
                }
                return false;
            }
            if (mode === 'status') {
                if (catNorm.includes(q) || catLabelNorm.includes(q) || statusNorm.includes(q)) return true;
                return chamado ? evaluateCriterion(chamado, 'status', val, v => String(v || '')).matched : false;
            }

            // mode === 'auto'
            const comp = extractCompositeClauses(val);
            for (const tag of comp.specialTags) {
                if (tag.id === 'foto_problema' && photo.categoria !== 'problema') return false;
                if (tag.id === 'foto_reparo' && photo.categoria !== 'reparo') return false;
                if (tag.id === 'foto_plaqueta' && photo.categoria !== 'plaqueta') return false;
                if (tag.id === 'foto_entrada' && photo.categoria !== 'entrada') return false;
                if (tag.id === 'foto_andamento' && photo.categoria !== 'andamento') return false;
                if (tag.id === 'praca' && !photo.isPraca) return false;
                if (tag.id === 'viaria' && photo.isPraca) return false;
                if (tag.id === 'emergencial' && (!chamado || !chamado.isDireto)) return false;
            }
            for (const stCode of comp.statusCodes) {
                if (photo.normalizedStatus && photo.normalizedStatus !== stCode) return false;
            }
            for (const ds of comp.dateSpecs) {
                const parsed = parseDateQuery(ds, comp.dateField === 'conclusao' ? 'conclusao' : 'abertura');
                const fakeItem = { dataAbertura: photo.data, dataConclusao: photo.data };
                if (parsed && !parsed.predicate(chamado || fakeItem)) return false;
            }
            for (const excl of comp.exclusions) {
                if (excl === 'praca' && photo.isPraca) return false;
                if (excl === 'viaria' && !photo.isPraca) return false;
                if ((excl === 'problema' || excl === 'antes') && photo.categoria === 'problema') return false;
                if ((excl === 'reparo' || excl === 'depois') && photo.categoria === 'reparo') return false;
                if (excl === 'plaqueta' && photo.categoria === 'plaqueta') return false;
                if (allNorm.includes(excl)) return false;
            }

            const tokens = (comp.remainingTokens.length > 0 || comp.specialTags.length > 0 || comp.exclusions.length > 0 || comp.dateSpecs.length > 0 || comp.statusCodes.length > 0)
                ? comp.remainingTokens
                : q.split(/\s+/).filter(Boolean);

            for (const tok of tokens) {
                let hit = false;
                if (protNorm.includes(tok)) { hit = true; hl.protocolo.push(tok); }
                if (plaqNorm.includes(tok)) { hit = true; hl.plaqueta.push(tok); }
                if (endNorm.includes(tok)) { hit = true; hl.endereco.push(tok); }
                if (tecNorm.includes(tok)) { hit = true; hl.tecnico.push(tok); }
                if (titNorm.includes(tok)) { hit = true; hl.titulo.push(tok); }
                if (catNorm.includes(tok) || catLabelNorm.includes(tok) || origNorm.includes(tok) || estNorm.includes(tok) || matNorm.includes(tok)) { hit = true; }
                if (!hit && chamado && evaluateCriterion(chamado, 'auto', tok, v => String(v || '')).matched) { hit = true; }
                if (!hit) return false;
            }
            return true;
        };

        for (const c of chips) {
            if (!evalOne(c.mode, c.value)) return { matched: false, highlightTerms: hl };
        }
        if (liveText) {
            if (!evalOne(activeMode, liveText)) return { matched: false, highlightTerms: hl };
        }
        return { matched: true, highlightTerms: hl };
    }

    window.SmartSearchEngine = {
        MODES,
        STATUS_CATALOG,
        PROBLEM_CATALOG,
        cleanStr,
        escapeHtml,
        highlightText,
        highlightMatches: highlightText,
        getMaterialsText,
        consumePrefixTrigger,
        parseStatusCodes,
        parseProblemCodes,
        parseDateQuery,
        parseDateIsoRange,
        extractCompositeClauses,
        detectQueryIntent,
        matchItem,
        matchMedicaoMaterialItem,
        matchMedicaoProtocoloItem,
        matchMedicaoGlosaItem,
        parsePlaquetaSmartState,
        matchPlaquetaCadastroRow,
        matchPlaquetaAprovacaoItem,
        matchPlaquetaHistoricoItem,
        matchFotoItem,
        buildSuggestions,
        toRemoteFilters
    };
})();
