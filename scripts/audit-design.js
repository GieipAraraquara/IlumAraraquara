#!/usr/bin/env node
'use strict';

/**
 * Auditoria automatizada de Design System — Sistema OS
 * Padrão oficial: Executive Precision (Opção A)
 * Referências:
 *   - docs/DESIGN.md
 *   - docs/BOAS_PRATICAS_TABELAS_FILTROS.md
 *   - docs/PADRAO_MODAIS_E_ZINDEX.md
 *
 * Uso:
 *   node scripts/audit-design.js
 *   node scripts/audit-design.js --json
 *   node scripts/audit-design.js --markdown <outputPath>
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');

const HTML_GROUPS = {
  'Painel.html': 'Painéis Operacionais',
  'Painel-Manutentor.html': 'Painéis Operacionais',
  'Mapa.html': 'Painéis Operacionais',
  'Abrir.html': 'Fluxo de OS',
  'Finalizar.html': 'Fluxo de OS',
  'Fotos.html': 'Fluxo de OS',
  'Controle-Plaquetas.html': 'Gestão & Controle',
  'Medicao.html': 'Gestão & Controle',
  'Relatorio.html': 'Gestão & Controle',
  'Auditoria.html': 'Gestão & Controle',
  'Configuracoes.html': 'Gestão & Controle',
  'Login.html': 'Autenticação',
  'Login-Servidor.html': 'Autenticação',
  'Cadastro.html': 'Autenticação',
  'callback-govbr.html': 'Autenticação',
  'index.html': 'Redirect',
};

const GROUP_ORDER = [
  'Painéis Operacionais',
  'Fluxo de OS',
  'Gestão & Controle',
  'Autenticação',
  'Outros',
  'Redirect',
  'Core / UI JS',
];

const SEVERITY_ORDER = ['CRITICA', 'ALTA', 'MEDIA', 'BAIXA'];
const SEVERITY_PENALTIES = {
  CRITICA: 15,
  ALTA: 10,
  MEDIA: 5,
  BAIXA: 2,
};

const CATEGORY_LABELS = {
  D1: 'D1 — Paleta & Tokens',
  D2: 'D2 — Tipografia & Hierarquia',
  D3: 'D3 — Layout & Shell',
  D4: 'D4 — Botões & Inputs',
  D5: 'D5 — Tabelas & Filtros',
  D6: 'D6 — Modais, Overlays & z-index',
  D7: 'D7 — CSS Duplicado & Assets',
  D8: 'D8 — Consistência de Dialogs & Badges',
};

const OFFICIAL_MODAL_BACKDROPS = new Set([
  'bg-slate-900/50',
  'bg-slate-900/60',
  'bg-slate-900/75',
  'bg-slate-950/80',
]);

const BODY_SHELL_REQUIRED_TOKENS = [
  'bg-background',
  'font-body-md',
  'text-on-surface',
  'overflow-hidden',
  'relative',
  'sidebar-collapsed',
];

const MAIN_SHELL_REQUIRED_TOKENS = [
  'ml-[260px]',
  'mt-16',
  'p-container-padding',
  'w-[calc(100%-260px)]',
  'h-[calc(100vh-64px)]',
  'overflow-y-auto',
];

// ============================================================================
// Descoberta de arquivos
// ============================================================================

function toPosixRelative(absPath) {
  return path.relative(ROOT_DIR, absPath).replace(/\\/g, '/');
}

function collectJsDir(relDir) {
  const absDir = path.join(ROOT_DIR, relDir);
  if (!fs.existsSync(absDir)) return [];
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => toPosixRelative(path.join(absDir, entry.name)))
    .sort((a, b) => a.localeCompare(b));
}

function discoverFiles() {
  const rootEntries = fs.readdirSync(ROOT_DIR, { withFileTypes: true });
  const htmlFiles = rootEntries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.html'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({
      file: name,
      absPath: path.join(ROOT_DIR, name),
      type: 'html',
      group: HTML_GROUPS[name] || 'Outros',
    }));

  const jsRelPaths = [];
  for (const rootJs of ['sidebar.js', 'header.js']) {
    if (fs.existsSync(path.join(ROOT_DIR, rootJs))) {
      jsRelPaths.push(rootJs);
    }
  }
  for (const dir of ['js/components', 'js/utils', 'js/controllers']) {
    jsRelPaths.push(...collectJsDir(dir));
  }
  for (const extraJs of [
    'js/domain/ChamadoModel.js',
    'js/guards/authGuard.js',
    'js/services/MapService.js',
    'js/services/OfflineSyncService.js',
  ]) {
    if (fs.existsSync(path.join(ROOT_DIR, extraJs))) {
      jsRelPaths.push(extraJs);
    }
  }

  const seenJs = new Set();
  const jsFiles = [];
  for (const rel of jsRelPaths) {
    const normalized = rel.replace(/\\/g, '/');
    if (normalized.startsWith('js/vendor/')) continue;
    if (seenJs.has(normalized)) continue;
    seenJs.add(normalized);
    jsFiles.push({
      file: normalized,
      absPath: path.join(ROOT_DIR, normalized),
      type: 'js',
      group: 'Core / UI JS',
    });
  }

  return [...htmlFiles, ...jsFiles];
}

// ============================================================================
// Utilitários de parsing & linhas
// ============================================================================

function getLineNumberAt(content, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

function normalizeLines(lineList) {
  return Array.from(new Set(lineList.filter((n) => Number.isInteger(n) && n > 0)))
    .sort((a, b) => a - b)
    .slice(0, 8);
}

function parseClassList(tagHtml) {
  if (!tagHtml) return [];
  const doubleMatch = tagHtml.match(/\bclass\s*=\s*"([^"]*)"/i);
  const singleMatch = tagHtml.match(/\bclass\s*=\s*'([^']*)'/i);
  const raw = (doubleMatch && doubleMatch[1]) || (singleMatch && singleMatch[1]) || '';
  return raw.trim().split(/\s+/).filter(Boolean);
}

function countSemanticTokens(content) {
  const colorTokenRegex =
    /\b(?:bg|text|border|ring|divide|from|to|via|placeholder|fill|stroke)-(?:surface(?:-container(?:-(?:lowest|low|high|highest))?|-dim|-bright|-variant|-tint)?|on-surface(?:-variant)?|inverse-(?:surface|on-surface)|outline(?:-variant)?|background|on-background|primary(?:-container|-fixed(?:-dim)?)?|on-primary(?:-container|-fixed(?:-variant)?)?|inverse-primary|secondary(?:-container|-fixed(?:-dim)?)?|on-secondary(?:-container|-fixed(?:-variant)?)?|tertiary(?:-container|-fixed(?:-dim)?)?|on-tertiary(?:-container|-fixed(?:-variant)?)?|error(?:-container)?|on-error(?:-container)?|success|warning|special)(?:\/\d+)?\b/g;

  const typoTokenRegex =
    /\b(?:font|text)-(?:headline-(?:lg|md|sm)|body-(?:lg|md)|label-(?:md|sm)|data-tabular)\b/g;

  const spacingTokenRegex =
    /\b(?:p|px|py|pt|pb|pl|pr|m|mx|my|gap)-(?:container-padding|card-gap|gutter)\b/g;

  const c1 = (content.match(colorTokenRegex) || []).length;
  const c2 = (content.match(typoTokenRegex) || []).length;
  const c3 = (content.match(spacingTokenRegex) || []).length;
  return c1 + c2 + c3;
}

function extractStyleBlocks(content) {
  const blocks = [];
  const regex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let match;
  while ((match = regex.exec(content)) !== null) {
    const startLine = getLineNumberAt(content, match.index);
    const endLine = getLineNumberAt(content, match.index + match[0].length);
    blocks.push({
      full: match[0],
      inner: match[1],
      index: match.index,
      startLine,
      endLine,
      lineCount: Math.max(1, endLine - startLine + 1),
    });
  }
  return blocks;
}

// ============================================================================
// Regras de Auditoria (D1 - D8)
// ============================================================================

function auditFile(fileInfo) {
  const content = fs.readFileSync(fileInfo.absPath, 'utf8');
  const lineArray = content.split(/\r?\n/);
  const isHtml = fileInfo.type === 'html';
  const isRedirect = fileInfo.file === 'index.html';
  const isModalManager = fileInfo.file === 'js/utils/modalManager.js';
  const hasSidebar = isHtml && /sidebar\.js/i.test(content);

  const semanticTokens = countSemanticTokens(content);
  const styleBlocks = isHtml ? extractStyleBlocks(content) : [];
  const styleLines = styleBlocks.reduce((sum, b) => sum + b.lineCount, 0);

  const findings = [];
  const addFinding = (category, severity, ruleId, count, lines, details) => {
    findings.push({
      file: fileInfo.file,
      category,
      severity,
      ruleId,
      count,
      lines: normalizeLines(lines),
      details,
    });
  };

  if (isRedirect) {
    return {
      file: fileInfo.file,
      type: fileInfo.type,
      group: fileInfo.group,
      hasSidebar: false,
      score: null,
      findingPenalty: 0,
      rawPenalty: 0,
      metrics: {
        lines: lineArray.length,
        semanticTokens,
        rawColorsCount: 0,
        styleLines,
      },
      findings: [],
    };
  }

  // --------------------------------------------------------------------------
  // D1 — Paleta & Tokens
  // --------------------------------------------------------------------------
  const rawColorRegex =
    /\b(?:bg|text|border|ring|divide|from|to|via)-(?:slate|gray|zinc|neutral|stone|blue|red)-\d+(?:\/\d+)?\b/g;
  const rawWhiteBlackRegex = /\b(?:bg-white|text-black|bg-black)\b(?![\/])/g;
  const hardcodedHexRegex = /\b(?:bg|text|border|ring)-\[#[0-9a-fA-F]{3,8}\]/g;
  const redRegex = /-(?:red)-\d+/g;
  const roseRegex = /-(?:rose)-\d+/g;

  let rawColorMatches = 0;
  const rawColorLines = [];
  let rawWhiteBlackMatches = 0;
  const rawWhiteBlackLines = [];
  let hardcodedHexMatches = 0;
  const hardcodedHexLines = [];
  let redCount = 0;
  let roseCount = 0;
  const redRoseLines = [];

  for (let idx = 0; idx < lineArray.length; idx++) {
    const lineText = lineArray[idx];
    const lineNum = idx + 1;

    const cMatches = lineText.match(rawColorRegex);
    if (cMatches) {
      let lineHit = false;
      for (const token of cMatches) {
        if (!OFFICIAL_MODAL_BACKDROPS.has(token)) {
          rawColorMatches++;
          lineHit = true;
        }
      }
      if (lineHit) rawColorLines.push(lineNum);
    }

    const wbMatches = lineText.match(rawWhiteBlackRegex);
    if (wbMatches) {
      rawWhiteBlackMatches += wbMatches.length;
      rawWhiteBlackLines.push(lineNum);
    }

    const hexMatches = lineText.match(hardcodedHexRegex);
    if (hexMatches) {
      hardcodedHexMatches += hexMatches.length;
      hardcodedHexLines.push(lineNum);
    }

    const rMatches = lineText.match(redRegex);
    const rsMatches = lineText.match(roseRegex);
    if (rMatches) {
      redCount += rMatches.length;
      redRoseLines.push(lineNum);
    }
    if (rsMatches) {
      roseCount += rsMatches.length;
      redRoseLines.push(lineNum);
    }
  }

  if (rawColorMatches > 0) {
    const sev = rawColorMatches >= 20 ? 'ALTA' : rawColorMatches >= 5 ? 'MEDIA' : 'BAIXA';
    addFinding(
      'D1',
      sev,
      'raw-colors',
      rawColorMatches,
      rawColorLines,
      `${rawColorMatches} ocorrência(s) de cores Tailwind cruas (slate/gray/zinc/neutral/stone/blue/red), excluindo backdrops oficiais de modal.`
    );
  }

  if (rawWhiteBlackMatches > 0) {
    const sev = rawWhiteBlackMatches >= 10 ? 'MEDIA' : 'BAIXA';
    addFinding(
      'D1',
      sev,
      'raw-white-black',
      rawWhiteBlackMatches,
      rawWhiteBlackLines,
      `${rawWhiteBlackMatches} ocorrência(s) de bg-white / text-black / bg-black em vez de tokens semânticos (surface-container-lowest, on-surface, primary).`
    );
  }

  if (hardcodedHexMatches > 0) {
    addFinding(
      'D1',
      'BAIXA',
      'hardcoded-hex',
      hardcodedHexMatches,
      hardcodedHexLines,
      `${hardcodedHexMatches} classe(s) Tailwind arbitrária(s) com hex hardcoded (ex.: text-[#...], bg-[#...]).`
    );
  }

  if (redCount > 0 && roseCount > 0) {
    addFinding(
      'D1',
      'MEDIA',
      'red-rose-mix',
      redCount + roseCount,
      redRoseLines,
      `Mistura de paletas red-* (${redCount}x) e rose-* (${roseCount}x) no mesmo arquivo em vez do token semântico error.`
    );
  }

  const rawColorsCount = rawColorMatches + rawWhiteBlackMatches + hardcodedHexMatches;

  // --------------------------------------------------------------------------
  // D2 — Tipografia & Hierarquia (apenas HTMLs, exceto index.html)
  // --------------------------------------------------------------------------
  if (isHtml) {
    const mainBlockMatch = content.match(/<main\b[\s\S]*?<\/main>/i);
    const bodyBlockMatch = content.match(/<body\b[\s\S]*?<\/body>/i);
    const scopeForH1 = mainBlockMatch ? mainBlockMatch[0] : bodyBlockMatch ? bodyBlockMatch[0] : content;
    const scopeOffset = mainBlockMatch
      ? mainBlockMatch.index
      : bodyBlockMatch
        ? bodyBlockMatch.index
        : 0;

    const h1Matches = [...scopeForH1.matchAll(/<h1\b([^<>]{0,800})>/gi)];
    if (h1Matches.length === 0) {
      const refLine = mainBlockMatch
        ? getLineNumberAt(content, mainBlockMatch.index)
        : bodyBlockMatch
          ? getLineNumberAt(content, bodyBlockMatch.index)
          : 1;
      addFinding(
        'D2',
        'MEDIA',
        'missing-h1',
        1,
        [refLine],
        mainBlockMatch
          ? 'Ausência de tag <h1> dentro de <main>.'
          : 'Ausência de tag <h1> dentro de <body>.'
      );
    } else {
      const badH1Lines = [];
      for (const hm of h1Matches) {
        const tagText = hm[0];
        const hasRawColor = /\btext-(?:slate|gray)-\d+\b|\btext-black\b(?![\/])/.test(tagText);
        const hasSemanticOrTitle =
          /\btext-on-surface\b/.test(tagText) || /\bpage-title\b/.test(tagText);
        if (hasRawColor || !hasSemanticOrTitle) {
          badH1Lines.push(getLineNumberAt(content, scopeOffset + hm.index));
        }
      }
      if (badH1Lines.length > 0) {
        addFinding(
          'D2',
          'MEDIA',
          'nonstandard-h1',
          badH1Lines.length,
          badH1Lines,
          'Tag <h1> usa cor crua (text-slate-*/text-gray-*/text-black) ou não utiliza text-on-surface / .page-title.'
        );
      }
    }

    const bodyTagMatch = content.match(/<body\b([^<>]{0,1000})>/i);
    if (hasSidebar && bodyTagMatch) {
      const bodyClasses = parseClassList(bodyTagMatch[0]);
      if (bodyClasses.includes('font-sans')) {
        addFinding(
          'D2',
          'BAIXA',
          'body-font-sans',
          1,
          [getLineNumberAt(content, bodyTagMatch.index)],
          'Página interna com sidebar.js usa font-sans no <body> em vez de font-body-md.'
        );
      }
    }
  }

  // --------------------------------------------------------------------------
  // D3 — Layout & Shell (apenas HTMLs, exceto index.html)
  // --------------------------------------------------------------------------
  if (isHtml) {
    const bodyTagMatch = content.match(/<body\b([^<>]{0,1000})>/i);
    const mainTagMatch = content.match(/<main\b([^<>]{0,1500})>/i);

    if (hasSidebar) {
      if (bodyTagMatch) {
        const bodyClasses = new Set(parseClassList(bodyTagMatch[0]));
        const missingBodyTokens = BODY_SHELL_REQUIRED_TOKENS.filter((t) => !bodyClasses.has(t));
        if (missingBodyTokens.length > 0) {
          addFinding(
            'D3',
            'MEDIA',
            'body-shell-mismatch',
            missingBodyTokens.length,
            [getLineNumberAt(content, bodyTagMatch.index)],
            `<body> sem tokens obrigatórios do shell: ${missingBodyTokens.join(', ')}.`
          );
        }
      }

      if (!mainTagMatch) {
        addFinding(
          'D3',
          'MEDIA',
          'main-shell-mismatch',
          1,
          [bodyTagMatch ? getLineNumberAt(content, bodyTagMatch.index) : 1],
          'Página com sidebar.js não possui elemento <main>.'
        );
      } else {
        const mainClasses = new Set(parseClassList(mainTagMatch[0]));
        const requiredMainTokens =
          fileInfo.file === 'Mapa.html'
            ? ['ml-[260px]', 'mt-16', 'w-[calc(100%-260px)]', 'h-[calc(100vh-64px)]']
            : MAIN_SHELL_REQUIRED_TOKENS;
        const missingMainTokens = requiredMainTokens.filter((t) => !mainClasses.has(t));
        if (missingMainTokens.length > 0) {
          addFinding(
            'D3',
            'MEDIA',
            'main-shell-mismatch',
            missingMainTokens.length,
            [getLineNumberAt(content, mainTagMatch.index)],
            `<main> sem tokens obrigatórios do shell: ${missingMainTokens.join(', ')}.`
          );
        }
      }
    } else if (bodyTagMatch) {
      const bodyClasses = parseClassList(bodyTagMatch[0]);
      const rawBgTokens = bodyClasses.filter((cls) =>
        /^(?:bg-slate-50|bg-gray-50|bg-\[#fcf8fa\])$/.test(cls)
      );
      if (rawBgTokens.length > 0) {
        addFinding(
          'D3',
          'MEDIA',
          'standalone-bg-raw',
          rawBgTokens.length,
          [getLineNumberAt(content, bodyTagMatch.index)],
          `Página standalone usa ${rawBgTokens.join(', ')} no <body> em vez de bg-background.`
        );
      }
    }
  }

  // --------------------------------------------------------------------------
  // D4 — Botões & Inputs
  // --------------------------------------------------------------------------
  const rawPrimaryBtnRegex = /\bbg-(?:blue|indigo)-(?:600|700)\b/g;
  let rawBtnCount = 0;
  const rawBtnLines = [];
  for (let idx = 0; idx < lineArray.length; idx++) {
    const m = lineArray[idx].match(rawPrimaryBtnRegex);
    if (m) {
      rawBtnCount += m.length;
      rawBtnLines.push(idx + 1);
    }
  }
  if (rawBtnCount > 0) {
    addFinding(
      'D4',
      'MEDIA',
      'raw-primary-btn',
      rawBtnCount,
      rawBtnLines,
      `${rawBtnCount} uso(s) de bg-blue-600/700 ou bg-indigo-600/700 em vez de bg-secondary / .btn-primary.`
    );
  }

  const formTagRegex = /<(?:input|select|textarea)\b[^<>]{0,800}>/gi;
  const rawFormPattern = /\b(?:border-slate-|border-gray-|focus:border-blue-|focus:ring-blue-)/;
  let rawFormCount = 0;
  const rawFormLines = [];
  let formMatch;
  while ((formMatch = formTagRegex.exec(content)) !== null) {
    if (rawFormPattern.test(formMatch[0])) {
      rawFormCount++;
      rawFormLines.push(getLineNumberAt(content, formMatch.index));
    }
  }
  if (rawFormCount > 0) {
    addFinding(
      'D4',
      'MEDIA',
      'raw-form-inputs',
      rawFormCount,
      rawFormLines,
      `${rawFormCount} campo(s) <input>/<select>/<textarea> usando bordas ou focus rings crus (border-slate-*, border-gray-*, focus:border-blue-*, focus:ring-blue-*).`
    );
  }

  // --------------------------------------------------------------------------
  // D5 — Tabelas & Filtros (apenas HTMLs com <table)
  // --------------------------------------------------------------------------
  if (isHtml && /<table\b/i.test(content)) {
    const theadRegex = /<thead\b[\s\S]*?<\/thead>/gi;
    const rawTheadLines = [];
    let theadMatch;
    while ((theadMatch = theadRegex.exec(content)) !== null) {
      if (/\b(?:bg|text)-(?:slate|gray)-/.test(theadMatch[0])) {
        rawTheadLines.push(getLineNumberAt(content, theadMatch.index));
      }
    }
    if (rawTheadLines.length > 0) {
      addFinding(
        'D5',
        'MEDIA',
        'table-header-raw',
        rawTheadLines.length,
        rawTheadLines,
        `${rawTheadLines.length} bloco(s) <thead> usando classes cruas (bg-slate-*, bg-gray-*, text-slate-*, text-gray-*).`
      );
    }

    const tableRegex = /<table\b/gi;
    const looseBarLines = [];
    let tblMatch;
    while ((tblMatch = tableRegex.exec(content)) !== null) {
      const sliceStart = Math.max(0, tblMatch.index - 1200);
      const beforeTable = content.slice(sliceStart, tblMatch.index);
      const withoutThead = beforeTable.replace(/<thead\b[\s\S]*?<\/thead>/gi, '');
      // Ignora formulários de inclusão/cadastro de itens imediatamente antes da tabela (não são barras de filtro)
      // e tabelas de prévia de importação de arquivo
      const isItemAddForm =
        /onclick\s*=\s*["']adicionar/i.test(withoutThead) ||
        />\s*Adicionar\s*<\/(?:span|button)>/i.test(withoutThead) ||
        /\bid\s*=\s*["']input(?:Material|Qtd)/i.test(withoutThead);
      const isFileImportPreview = /type\s*=\s*["']file["']|preview-importacao-csv/i.test(withoutThead);
      if (/<div\b/i.test(withoutThead) && !isItemAddForm && !isFileImportPreview) {
        const controlMatches = [...withoutThead.matchAll(/<(select|input)\b[^<>]{0,800}>/gi)];
        const filterCandidate = controlMatches.some((cm) => {
          const tag = cm[0];
          if (/type\s*=\s*["'](?:hidden|checkbox|radio)["']/i.test(tag)) return false;
          return true;
        });
        if (filterCandidate) {
          looseBarLines.push(getLineNumberAt(content, tblMatch.index));
        }
      }
    }
    if (looseBarLines.length > 0) {
      addFinding(
        'D5',
        'BAIXA',
        'table-loose-filter-bar',
        looseBarLines.length,
        looseBarLines,
        'Heurística para verificação manual: detectado <div> com <select> ou <input> nos ~1200 caracteres imediatamente anteriores à <table> (fora de <thead>), possível barra de filtro solta.'
      );
    }
  }

  // --------------------------------------------------------------------------
  // D6 — Modais, Overlays & z-index (ignorar js/utils/modalManager.js)
  // --------------------------------------------------------------------------
  if (!isModalManager) {
    const zRegex = /z-\[(\d+)\]|z-index\s*:\s*(\d+)/g;
    const reservedLines = [];
    const reservedVals = [];
    const excessiveLines = [];
    const excessiveVals = [];
    const highManualLines = [];
    const highManualVals = [];
    const authGuardOfflineLines = [];

    for (let idx = 0; idx < lineArray.length; idx++) {
      const lineText = lineArray[idx];
      const lineNum = idx + 1;
      let zm;
      zRegex.lastIndex = 0;
      while ((zm = zRegex.exec(lineText)) !== null) {
        const zVal = Number(zm[1] || zm[2]);
        if (!Number.isFinite(zVal)) continue;

        if (zVal >= 110010 && zVal <= 199990) {
          reservedLines.push(lineNum);
          reservedVals.push(zVal);
        } else if (zVal >= 1000000) {
          excessiveLines.push(lineNum);
          excessiveVals.push(zVal);
        } else if ((zVal >= 90000 && zVal < 110010) || (zVal > 199990 && zVal < 1000000)) {
          const isToastLine = /\btoast\b/i.test(lineText) && !/fixed\s+inset-0/i.test(lineText);
          const ctx = lineArray.slice(Math.max(0, idx - 2), idx + 1).join(' ');
          const isAuditPopoverLine = /audit-global-popover/i.test(ctx) && zVal < 1000000;
          if (isToastLine || isAuditPopoverLine) continue;

          if (fileInfo.file === 'js/guards/authGuard.js') {
            authGuardOfflineLines.push(lineNum);
          } else {
            highManualLines.push(lineNum);
            highManualVals.push(zVal);
          }
        }
      }
    }

    if (reservedVals.length > 0) {
      addFinding(
        'D6',
        'CRITICA',
        'zindex-reserved-collision',
        reservedVals.length,
        reservedLines,
        `z-index na faixa reservada ao ModalStackManager (110010–199990): ${Array.from(new Set(reservedVals)).join(', ')}.`
      );
    }

    if (excessiveVals.length > 0) {
      addFinding(
        'D6',
        'CRITICA',
        'zindex-excessive',
        excessiveVals.length,
        excessiveLines,
        `z-index >= 1000000 detectado: ${Array.from(new Set(excessiveVals)).join(', ')} (verificar se é tooltip/popover global de auditoria ou uso excessivo).`
      );
    }

    if (highManualVals.length > 0) {
      addFinding(
        'D6',
        'ALTA',
        'zindex-high-manual',
        highManualVals.length,
        highManualLines,
        `${highManualVals.length} ocorrência(s) de z-index alto manual (>= 90000) em vez de delegar empilhamento ao ModalStackManager: ${Array.from(new Set(highManualVals)).join(', ')}.`
      );
    }

    if (authGuardOfflineLines.length > 0) {
      addFinding(
        'D6',
        'MEDIA',
        'zindex-high-manual',
        authGuardOfflineLines.length,
        authGuardOfflineLines,
        'Overlay de bloqueio offline em authGuard.js usa z-[99999] manual (exceção controlada com data-modal-no-esc, revisar alinhamento com escala).'
      );
    }

    // escape-listener-bypass
    const hasKeydown = /\bkeydown\b/.test(content);
    const escapeLineNums = [];
    if (hasKeydown) {
      for (let idx = 0; idx < lineArray.length; idx++) {
        if (!/['"]Escape['"]/.test(lineArray[idx])) continue;

        const before = lineArray.slice(Math.max(0, idx - 8), idx + 1).join('\n');
        const afterImmediate = lineArray.slice(idx, Math.min(lineArray.length, idx + 4)).join('\n');

        // Caso A: fallback guardado por !window.ModalStackManager (ex.: systemDialog.js standalone)
        if (/!\s*window\.ModalStackManager\b/.test(before) || /!\s*window\.ModalStackManager\b/.test(afterImmediate)) {
          continue;
        }

        // Caso B: listener local de <input> combobox/autocomplete (não document/window)
        const listenerBefore = lineArray.slice(Math.max(0, idx - 100), idx + 1).join('\n');
        const inputListenerRegex = /(?:^|[^a-zA-Z0-9_$])(?:this\.)?input\.addEventListener\(\s*['"]keydown['"]/g;
        const globalListenerRegex = /\b(?:document|window)\.addEventListener\(\s*['"]keydown['"]/g;
        let lastInputIdx = -1;
        let lastGlobalIdx = -1;
        let match;
        while ((match = inputListenerRegex.exec(listenerBefore)) !== null) lastInputIdx = match.index;
        while ((match = globalListenerRegex.exec(listenerBefore)) !== null) lastGlobalIdx = match.index;
        if (
          lastInputIdx !== -1 &&
          lastInputIdx > lastGlobalIdx &&
          !/\bfunction\s+\w*keydown/i.test(listenerBefore.slice(lastInputIdx))
        ) {
          continue;
        }

        // Caso C: listener keydown em document/window que só fecha dropdown/popover/tooltip e NÃO fecha modal
        const afterLines = [];
        for (let k = idx; k < Math.min(lineArray.length, idx + 7); k++) {
          afterLines.push(lineArray[k]);
          if (k > idx && /^\s*\}\s*\)\s*;/.test(lineArray[k])) break;
        }
        const after = afterLines.join('\n');
        const mentionsDropdownOrPopover = /\b(?:Dropdown|Popover|Tooltip|closeAllDropdowns|closeAllMedicaoFilterDropdowns)\b|dropdown|popover|tooltip/i.test(after);
        if (mentionsDropdownOrPopover) {
          const sanitizedAfter = after.replace(
            /\b(?:fechar|close)[A-Za-z0-9_]*(?:Dropdowns?|Popovers?|Tooltips?)\b/gi,
            ''
          );
          const closesModalOrDialog =
            /(?:modal|lightbox|dialog)/i.test(sanitizedAfter) ||
            /\b(?:fechar|close)[A-Z]/.test(sanitizedAfter);
          if (!closesModalOrDialog) {
            continue;
          }
        }

        // Caso D: handler que apenas cancela modo de seleção de rota na tabela quando não há modal aberto
        if (
          /\b(?:cancelarModoRotaPainel|modoSelecaoRotaPainel)\b/.test(after) &&
          /\bif\s*\(\s*!\s*modalOpen\s*\)/.test(after)
        ) {
          continue;
        }

        escapeLineNums.push(idx + 1);
      }
      if (escapeLineNums.length > 0) {
        addFinding(
          'D6',
          'ALTA',
          'escape-listener-bypass',
          escapeLineNums.length,
          escapeLineNums,
          `Listener de keydown com 'Escape'/"Escape" fora do modalManager.js (linhas de Escape: ${escapeLineNums.slice(0, 8).join(', ')}).`
        );
      }
    }
  }

  // missing-modal-manager (HTML standalone sem sidebar.js com fixed inset-0 e sem modalManager.js)
  if (isHtml && !hasSidebar) {
    const fixedInsetMatches = [];
    for (let idx = 0; idx < lineArray.length; idx++) {
      if (/\bfixed\s+inset-0\b/.test(lineArray[idx])) {
        fixedInsetMatches.push(idx + 1);
      }
    }
    if (fixedInsetMatches.length > 0 && !/modalManager\.js/i.test(content)) {
      addFinding(
        'D6',
        'MEDIA',
        'missing-modal-manager',
        fixedInsetMatches.length,
        fixedInsetMatches,
        'Página standalone usa overlay fixed inset-0 sem importar js/utils/modalManager.js.'
      );
    }
  }

  // --------------------------------------------------------------------------
  // D7 — CSS Duplicado & Assets (apenas HTMLs, exceto index.html)
  // --------------------------------------------------------------------------
  if (isHtml) {
    const styleRules = [
      {
        ruleId: 'dup-style-material-symbols',
        severity: 'BAIXA',
        regex: /\.material-symbols-outlined\b/,
        label: '.material-symbols-outlined',
      },
      {
        ruleId: 'dup-style-sidebar-collapsed',
        severity: 'MEDIA',
        regex: /\.sidebar-collapsed\b/,
        label: '.sidebar-collapsed',
      },
      {
        ruleId: 'dup-style-select-reset',
        severity: 'BAIXA',
        regex: /select\s*,\s*select\.problem-select/,
        label: 'select, select.problem-select',
      },
      {
        ruleId: 'dup-style-mapbox-marker',
        severity: 'BAIXA',
        regex: /\.mapboxgl-marker\b/,
        label: '.mapboxgl-marker',
      },
    ];

    for (const sr of styleRules) {
      const hitLines = [];
      for (const blk of styleBlocks) {
        const m = blk.full.match(sr.regex);
        if (m) {
          hitLines.push(getLineNumberAt(content, blk.index + m.index));
        }
      }
      if (hitLines.length > 0) {
        addFinding(
          'D7',
          sr.severity,
          sr.ruleId,
          hitLines.length,
          hitLines,
          `Bloco <style> inline redefinindo ${sr.label}.`
        );
      }
    }

    const localMatLines = [];
    const googleMatLines = [];
    for (let idx = 0; idx < lineArray.length; idx++) {
      const lineText = lineArray[idx];
      if (/fonts\/material-symbols\.css/i.test(lineText)) {
        localMatLines.push(idx + 1);
      }
      if (/<link\b[^>]*fonts\.googleapis\.com[^>]*Material\+Symbols\+Outlined/i.test(lineText)) {
        googleMatLines.push(idx + 1);
      }
    }
    if (localMatLines.length > 0 && googleMatLines.length > 0) {
      addFinding(
        'D7',
        'MEDIA',
        'dup-material-symbols-link',
        localMatLines.length + googleMatLines.length,
        [...localMatLines, ...googleMatLines],
        'Importação duplicada de Material Symbols: fonts/material-symbols.css + link do Google Fonts.'
      );
    }

    const mapboxV2Lines = [];
    const leafletLines = [];
    const tailwindNoCacheLines = [];
    for (let idx = 0; idx < lineArray.length; idx++) {
      const lineText = lineArray[idx];
      const lineNum = idx + 1;
      if (/mapbox-gl-js\/v2\./i.test(lineText)) mapboxV2Lines.push(lineNum);
      if (/leaflet\.(?:css|js)/i.test(lineText)) leafletLines.push(lineNum);
      if (/css\/tailwind\.min\.css(?!\?v=)/i.test(lineText)) tailwindNoCacheLines.push(lineNum);
    }

    if (mapboxV2Lines.length > 0) {
      addFinding(
        'D7',
        'MEDIA',
        'mapbox-version-mismatch',
        mapboxV2Lines.length,
        mapboxV2Lines,
        'Referência ao mapbox-gl-js v2.* defasado face ao padrão v3.1.2.'
      );
    }

    if (leafletLines.length > 0) {
      addFinding(
        'D7',
        'ALTA',
        'legacy-leaflet',
        leafletLines.length,
        leafletLines,
        'Referência legada ao Leaflet (leaflet.css/leaflet.js) em vez de Mapbox GL JS.'
      );
    }

    if (tailwindNoCacheLines.length > 0) {
      addFinding(
        'D7',
        'BAIXA',
        'tailwind-no-cachebust',
        tailwindNoCacheLines.length,
        tailwindNoCacheLines,
        'Referência a css/tailwind.min.css sem parâmetro de cache-busting (?v=XX).'
      );
    }
  }

  // --------------------------------------------------------------------------
  // D8 — Consistência de Dialogs & Badges
  // --------------------------------------------------------------------------
  if (
    fileInfo.file.startsWith('js/utils/') &&
    /(?:dialog|modal|confirm)/i.test(path.basename(fileInfo.file))
  ) {
    const dialogThemeRegex = /\b(?:bg-white(?![\/])|border-slate-200|text-slate-900|bg-blue-600)\b/g;
    let dialogRawCount = 0;
    const dialogRawLines = [];
    for (let idx = 0; idx < lineArray.length; idx++) {
      const m = lineArray[idx].match(dialogThemeRegex);
      if (m) {
        dialogRawCount += m.length;
        dialogRawLines.push(idx + 1);
      }
    }
    if (dialogRawCount > 0) {
      addFinding(
        'D8',
        'ALTA',
        'dialog-raw-theme',
        dialogRawCount,
        dialogRawLines,
        `${dialogRawCount} ocorrência(s) de tema cru (bg-white, border-slate-200, text-slate-900, bg-blue-600) em utilitário de modal/dialog.`
      );
    }
  }

  // --------------------------------------------------------------------------
  // Cálculo de Score Determinístico (0–100)
  // --------------------------------------------------------------------------
  const seenRuleIds = new Set();
  let findingPenalty = 0;
  for (const f of findings) {
    if (!seenRuleIds.has(f.ruleId)) {
      seenRuleIds.add(f.ruleId);
      findingPenalty += SEVERITY_PENALTIES[f.severity] || 0;
    }
  }

  const ratio = rawColorsCount / Math.max(1, rawColorsCount + semanticTokens);
  const rawPenalty = rawColorsCount > 0 ? Math.min(35, Math.round(ratio * 35)) : 0;
  const score = Math.max(0, Math.min(100, 100 - findingPenalty - rawPenalty));

  return {
    file: fileInfo.file,
    type: fileInfo.type,
    group: fileInfo.group,
    hasSidebar,
    score,
    findingPenalty,
    rawPenalty,
    metrics: {
      lines: lineArray.length,
      semanticTokens,
      rawColorsCount,
      styleLines,
    },
    findings,
  };
}

// ============================================================================
// Agregação
// ============================================================================

function average(nums) {
  if (!nums.length) return 0;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1));
}

function runAudit() {
  const discovered = discoverFiles();
  const fileReports = discovered.map(auditFile);

  const allFindings = fileReports
    .flatMap((r) => r.findings)
    .sort((a, b) => {
      const sDiff = SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
      if (sDiff !== 0) return sDiff;
      const fDiff = a.file.localeCompare(b.file);
      if (fDiff !== 0) return fDiff;
      return a.ruleId.localeCompare(b.ruleId);
    });

  const scoredFiles = fileReports.filter((r) => r.score !== null);
  const visualHtmlFiles = fileReports.filter((r) => r.type === 'html' && r.score !== null);
  const jsFiles = fileReports.filter((r) => r.type === 'js' && r.score !== null);

  const bySeverity = { CRITICA: 0, ALTA: 0, MEDIA: 0, BAIXA: 0 };
  const byCategory = { D1: 0, D2: 0, D3: 0, D4: 0, D5: 0, D6: 0, D7: 0, D8: 0 };
  for (const f of allFindings) {
    bySeverity[f.severity] = (bySeverity[f.severity] || 0) + 1;
    byCategory[f.category] = (byCategory[f.category] || 0) + 1;
  }

  const totals = fileReports.reduce(
    (acc, r) => {
      acc.semanticTokens += r.metrics.semanticTokens;
      acc.rawColorsCount += r.metrics.rawColorsCount;
      acc.styleLines += r.metrics.styleLines;
      return acc;
    },
    { semanticTokens: 0, rawColorsCount: 0, styleLines: 0 }
  );

  const byGroup = {};
  for (const grp of GROUP_ORDER) {
    const items = fileReports.filter((r) => r.group === grp);
    if (items.length === 0) continue;
    const grpScored = items.filter((r) => r.score !== null);
    const grpFindings = items.flatMap((r) => r.findings);
    const grpSev = { CRITICA: 0, ALTA: 0, MEDIA: 0, BAIXA: 0 };
    for (const f of grpFindings) grpSev[f.severity]++;
    byGroup[grp] = {
      fileCount: items.length,
      averageScore: grpScored.length ? average(grpScored.map((r) => r.score)) : null,
      findingsCount: grpFindings.length,
      bySeverity: grpSev,
    };
  }

  return {
    generatedAt: new Date().toISOString(),
    standard: 'Executive Precision (Opção A)',
    formula: {
      base: 100,
      severityPenaltiesOncePerRule: SEVERITY_PENALTIES,
      rawPenaltyFormula:
        'rawColorsCount > 0 ? Math.min(35, Math.round((rawColorsCount / Math.max(1, rawColorsCount + semanticTokens)) * 35)) : 0',
      finalFormula: 'Math.max(0, Math.min(100, 100 - findingPenalty - rawPenalty))',
      excludedFromAverage: ['index.html'],
    },
    summary: {
      totalFiles: fileReports.length,
      htmlFiles: fileReports.filter((r) => r.type === 'html').length,
      visualHtmlFiles: visualHtmlFiles.length,
      jsFiles: jsFiles.length,
      averageScoreAll: average(scoredFiles.map((r) => r.score)),
      averageScoreHtml: average(visualHtmlFiles.map((r) => r.score)),
      averageScoreJs: average(jsFiles.map((r) => r.score)),
      totalFindings: allFindings.length,
      bySeverity,
      byCategory,
      totals,
      byGroup,
    },
    files: fileReports,
    findings: allFindings,
  };
}

// ============================================================================
// Formatadores de Saída (CLI e Markdown)
// ============================================================================

function pad(str, len, alignRight = false) {
  const s = String(str);
  if (s.length >= len) return s;
  const spaces = ' '.repeat(len - s.length);
  return alignRight ? spaces + s : s + spaces;
}

function formatStdoutReport(report) {
  const { summary, files, findings } = report;
  const lines = [];

  lines.push('======================================================================================');
  lines.push(' AUDITORIA DE DESIGN SYSTEM — SISTEMA OS (Executive Precision / Opção A)');
  lines.push('======================================================================================');
  lines.push(
    ` Arquivos varridos: ${summary.totalFiles} (${summary.htmlFiles} HTMLs [${summary.visualHtmlFiles} visuais + 1 redirect] | ${summary.jsFiles} módulos JS)`
  );
  lines.push(
    ` Média Geral: ${summary.averageScoreAll}/100  |  Média HTMLs Visuais: ${summary.averageScoreHtml}/100  |  Média JS UI: ${summary.averageScoreJs}/100`
  );
  lines.push(
    ` Tokens Semânticos: ${summary.totals.semanticTokens}  |  Cores Cruas: ${summary.totals.rawColorsCount}  |  Linhas <style>: ${summary.totals.styleLines}`
  );
  lines.push(
    ` Achados (${summary.totalFindings}): CRITICA=${summary.bySeverity.CRITICA}  ALTA=${summary.bySeverity.ALTA}  MEDIA=${summary.bySeverity.MEDIA}  BAIXA=${summary.bySeverity.BAIXA}`
  );
  lines.push('');

  lines.push('--- TOTAIS POR DIMENSÃO --------------------------------------------------------------');
  for (const cat of Object.keys(CATEGORY_LABELS)) {
    lines.push(`  ${pad(CATEGORY_LABELS[cat], 42)} ${pad(summary.byCategory[cat] || 0, 4, true)} achado(s)`);
  }
  lines.push('');

  lines.push('--- PLACAR POR ARQUIVO ---------------------------------------------------------------');
  lines.push(
    ` ${pad('Arquivo', 34)} ${pad('Grupo', 21)} ${pad('Score', 6, true)} ${pad('Sem', 5, true)} ${pad('Raw', 5, true)} ${pad('Style', 5, true)} ${pad('C/A/M/B', 11, true)}`
  );
  lines.push(' ' + '-'.repeat(92));

  const sortedFiles = [...files].sort((a, b) => {
    const gDiff = GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group);
    if (gDiff !== 0) return gDiff;
    if (a.score === null && b.score === null) return a.file.localeCompare(b.file);
    if (a.score === null) return 1;
    if (b.score === null) return -1;
    return a.score - b.score || a.file.localeCompare(b.file);
  });

  for (const f of sortedFiles) {
    const sevCounts = { CRITICA: 0, ALTA: 0, MEDIA: 0, BAIXA: 0 };
    for (const fd of f.findings) sevCounts[fd.severity]++;
    const camb = `${sevCounts.CRITICA}/${sevCounts.ALTA}/${sevCounts.MEDIA}/${sevCounts.BAIXA}`;
    const scoreStr = f.score === null ? 'N/A' : String(f.score);
    lines.push(
      ` ${pad(f.file, 34)} ${pad(f.group, 21)} ${pad(scoreStr, 6, true)} ${pad(f.metrics.semanticTokens, 5, true)} ${pad(f.metrics.rawColorsCount, 5, true)} ${pad(f.metrics.styleLines, 5, true)} ${pad(camb, 11, true)}`
    );
  }
  lines.push('');

  const topPriority = findings.filter((f) => f.severity === 'CRITICA' || f.severity === 'ALTA');
  lines.push(`--- ACHADOS CRITICOS E ALTOS (${topPriority.length}) ------------------------------------------------`);
  if (topPriority.length === 0) {
    lines.push('  Nenhum achado crítico ou alto.');
  } else {
    for (const f of topPriority) {
      const lineStr = f.lines.length ? `L${f.lines.join(', L')}` : '-';
      lines.push(`  [${f.severity}] ${f.file} | ${f.category}/${f.ruleId} (${f.count}x) | ${lineStr}`);
      lines.push(`      -> ${f.details}`);
    }
  }
  lines.push('======================================================================================');

  return lines.join('\n');
}

function formatMarkdownReport(report) {
  const { summary, files, findings, generatedAt } = report;
  const md = [];

  md.push('# Auditoria de Design System — Sistema OS');
  md.push('');
  md.push(`- **Padrão de Referência:** ${report.standard} (\`docs/DESIGN.md\`, \`docs/BOAS_PRATICAS_TABELAS_FILTROS.md\`, \`docs/PADRAO_MODAIS_E_ZINDEX.md\`)`);
  md.push(`- **Gerado em:** \`${generatedAt}\``);
  md.push(`- **Escopo varrido:** ${summary.totalFiles} arquivos (${summary.visualHtmlFiles} HTMLs visuais, 1 redirect \`index.html\`, ${summary.jsFiles} módulos JS de UI)`);
  md.push('');
  md.push('## Fórmula Determinística de Score (0–100)');
  md.push('');
  md.push('Cada arquivo visual/UI (exceto `index.html`, classificado como `Redirect` com `score: null` e excluído das médias) recebe um score determinístico de `0` a `100`:');
  md.push('');
  md.push('1. **Base inicial:** `100` pontos.');
  md.push('2. **Penalidade por achado (`findingPenalty`):** aplicada **uma única vez por `ruleId`** distinto no arquivo, conforme a severidade:');
  md.push('   - `CRITICA`: `-15` pontos');
  md.push('   - `ALTA`: `-10` pontos');
  md.push('   - `MEDIA`: `-5` pontos');
  md.push('   - `BAIXA`: `-2` pontos');
  md.push('3. **Penalidade proporcional de cores cruas vs tokens semânticos (`rawPenalty`):** aplicada apenas se `rawColorsCount > 0`:');
  md.push('   - `ratio = rawColorsCount / Math.max(1, rawColorsCount + semanticTokens)`');
  md.push('   - `rawPenalty = Math.min(35, Math.round(ratio * 35))`');
  md.push('4. **Score final:** `Math.max(0, Math.min(100, 100 - findingPenalty - rawPenalty))`.');
  md.push('');
  md.push('## Resumo Executivo');
  md.push('');
  md.push('| Indicador | Valor |');
  md.push('| :--- | ---: |');
  md.push(`| Média Geral (arquivos pontuados) | **${summary.averageScoreAll}/100** |`);
  md.push(`| Média HTMLs Visuais (${summary.visualHtmlFiles} páginas) | **${summary.averageScoreHtml}/100** |`);
  md.push(`| Média Módulos JS UI (${summary.jsFiles} arquivos) | **${summary.averageScoreJs}/100** |`);
  md.push(`| Total de Achados | **${summary.totalFindings}** |`);
  md.push(`| Severidade — CRITICA / ALTA / MEDIA / BAIXA | ${summary.bySeverity.CRITICA} / ${summary.bySeverity.ALTA} / ${summary.bySeverity.MEDIA} / ${summary.bySeverity.BAIXA} |`);
  md.push(`| Tokens Semânticos (total) | ${summary.totals.semanticTokens} |`);
  md.push(`| Cores Cruas (total) | ${summary.totals.rawColorsCount} |`);
  md.push(`| Linhas em blocos \`<style>\` (HTMLs) | ${summary.totals.styleLines} |`);
  md.push('');
  md.push('### Resumo por Grupo');
  md.push('');
  md.push('| Grupo | Arquivos | Média Score | Achados | Crítica | Alta | Média | Baixa |');
  md.push('| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const grp of GROUP_ORDER) {
    const g = summary.byGroup[grp];
    if (!g) continue;
    const avgStr = g.averageScore === null ? 'N/A' : `${g.averageScore}/100`;
    md.push(
      `| ${grp} | ${g.fileCount} | ${avgStr} | ${g.findingsCount} | ${g.bySeverity.CRITICA} | ${g.bySeverity.ALTA} | ${g.bySeverity.MEDIA} | ${g.bySeverity.BAIXA} |`
    );
  }
  md.push('');
  md.push('### Totais por Dimensão (D1–D8)');
  md.push('');
  md.push('| Dimensão | Achados |');
  md.push('| :--- | ---: |');
  for (const cat of Object.keys(CATEGORY_LABELS)) {
    md.push(`| ${CATEGORY_LABELS[cat]} | ${summary.byCategory[cat] || 0} |`);
  }
  md.push('');
  md.push('## Placar Completo por Arquivo');
  md.push('');
  md.push('| Arquivo | Grupo | Score | Pen. Regras | Pen. Cores | Tokens Sem. | Cores Cruas | Linhas `<style>` | C / A / M / B |');
  md.push('| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |');

  const sortedFiles = [...files].sort((a, b) => {
    const gDiff = GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group);
    if (gDiff !== 0) return gDiff;
    if (a.score === null && b.score === null) return a.file.localeCompare(b.file);
    if (a.score === null) return 1;
    if (b.score === null) return -1;
    return a.score - b.score || a.file.localeCompare(b.file);
  });

  for (const f of sortedFiles) {
    const sevCounts = { CRITICA: 0, ALTA: 0, MEDIA: 0, BAIXA: 0 };
    for (const fd of f.findings) sevCounts[fd.severity]++;
    const scoreStr = f.score === null ? 'N/A (Redirect)' : `**${f.score}**`;
    md.push(
      `| \`${f.file}\` | ${f.group} | ${scoreStr} | -${f.findingPenalty} | -${f.rawPenalty} | ${f.metrics.semanticTokens} | ${f.metrics.rawColorsCount} | ${f.metrics.styleLines} | ${sevCounts.CRITICA} / ${sevCounts.ALTA} / ${sevCounts.MEDIA} / ${sevCounts.BAIXA} |`
    );
  }
  md.push('');
  md.push('## Detalhamento de Achados');
  md.push('');

  for (const sev of SEVERITY_ORDER) {
    const sevFindings = findings.filter((f) => f.severity === sev);
    md.push(`### Severidade ${sev} (${sevFindings.length})`);
    md.push('');
    if (sevFindings.length === 0) {
      md.push('_Nenhum achado registrado nesta severidade._');
      md.push('');
      continue;
    }
    md.push('| Arquivo | Dimensão | Regra | Ocorrências | Linhas (até 8) | Detalhes |');
    md.push('| :--- | :---: | :--- | ---: | :--- | :--- |');
    for (const fd of sevFindings) {
      const lineStr = fd.lines.length ? fd.lines.map((n) => `L${n}`).join(', ') : '-';
      const safeDetails = fd.details.replace(/\|/g, '\\|');
      md.push(
        `| \`${fd.file}\` | ${fd.category} | \`${fd.ruleId}\` | ${fd.count} | ${lineStr} | ${safeDetails} |`
      );
    }
    md.push('');
  }

  return md.join('\n');
}

// ============================================================================
// CLI Entrypoint
// ============================================================================

function main() {
  const args = process.argv.slice(2);
  const isJson = args.includes('--json');
  const mdFlagIndex = args.indexOf('--markdown');

  if (isJson && mdFlagIndex !== -1) {
    console.error('Erro: não combine --json com --markdown.');
    process.exit(1);
  }

  if (mdFlagIndex !== -1) {
    const outputPathArg = args[mdFlagIndex + 1];
    if (!outputPathArg || outputPathArg.startsWith('--')) {
      console.error('Erro: informe o caminho de saída após --markdown <outputPath>.');
      process.exit(1);
    }
    const report = runAudit();
    const resolvedOutput = path.isAbsolute(outputPathArg)
      ? outputPathArg
      : path.resolve(process.cwd(), outputPathArg);
    fs.mkdirSync(path.dirname(resolvedOutput), { recursive: true });
    fs.writeFileSync(resolvedOutput, formatMarkdownReport(report), 'utf8');
    console.log(
      `Relatório Markdown gravado em: ${resolvedOutput} (${report.summary.totalFiles} arquivos, ${report.summary.totalFindings} achados, média geral ${report.summary.averageScoreAll}/100).`
    );
    return;
  }

  const report = runAudit();

  if (isJson) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    return;
  }

  process.stdout.write(formatStdoutReport(report) + '\n');
}

main();
