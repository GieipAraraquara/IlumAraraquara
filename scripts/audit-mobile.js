#!/usr/bin/env node
'use strict';

/**
 * Auditoria automatizada de Responsividade & Padrão Mobile — Sistema OS
 * Padrão oficial: docs/PADRAO_MOBILE.md (complementar a docs/DESIGN.md)
 *
 * Uso:
 *   node scripts/audit-mobile.js
 *   node scripts/audit-mobile.js --json
 *   node scripts/audit-mobile.js --markdown <outputPath>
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
  'Configuração & PWA',
];

const AUTH_HTMLS = new Set([
  'Login.html',
  'Login-Servidor.html',
  'Cadastro.html',
  'callback-govbr.html',
]);

const HEAVY_TABLE_HTMLS = new Set([
  'Painel.html',
  'Painel-Manutentor.html',
  'Auditoria.html',
  'Medicao.html',
  'Controle-Plaquetas.html',
]);

const MODAL_JS_FILES = new Set([
  'js/utils/systemDialog.js',
  'js/utils/confirmModal.js',
  'js/utils/galeriaFotosModal.js',
  'js/utils/historicoPlaquetaModal.js',
  'js/utils/corrigirPlaquetaOS.js',
]);

const MOBILE_UTILITY_CLASSES = [
  'modal-mobile-fullscreen',
  'modal-mobile-sheet',
  'modal-open-lock',
  'table-responsive-scroll',
  'table-sticky-first',
  'mobile-bottom-nav',
  'mobile-card-list',
  'mobile-dropdown-sheet',
  'mobile-map-fullscreen',
  'touch-visible',
  'touch-target',
  'no-scrollbar',
];

const SEVERITY_ORDER = ['CRITICA', 'ALTA', 'MEDIA', 'BAIXA'];
const SEVERITY_PENALTIES = {
  CRITICA: 15,
  ALTA: 10,
  MEDIA: 5,
  BAIXA: 2,
};

const DIMENSION_LABELS = {
  M1: 'M1 — Viewport, Safe-Area, Auth & PWA',
  M2: 'M2 — Shell Mobile (CSS, Sidebar, Header)',
  M3: 'M3 — Tabelas Responsivas & Cards Mobile',
  M4: 'M4 — Modais Mobile Contextuais',
  M5: 'M5 — Grids Responsivos',
  M6: 'M6 — Interações Touch & Hover-Only',
  M7: 'M7 — Mapas, Câmera & Split Views',
  M8: 'M8 — Anti-Zoom iOS & Tailwind Safelist',
};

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

  const fixedJsTargets = [
    'js/utils/modalManager.js',
    'js/utils/systemDialog.js',
    'js/utils/confirmModal.js',
    'js/utils/galeriaFotosModal.js',
    'js/utils/historicoPlaquetaModal.js',
    'js/utils/corrigirPlaquetaOS.js',
    'js/guards/authGuard.js',
  ];
  for (const rel of fixedJsTargets) {
    if (fs.existsSync(path.join(ROOT_DIR, rel))) {
      jsRelPaths.push(rel);
    }
  }

  for (const dir of ['js/controllers', 'js/components']) {
    jsRelPaths.push(...collectJsDir(dir));
  }

  if (fs.existsSync(path.join(ROOT_DIR, 'js/services/MapService.js'))) {
    jsRelPaths.push('js/services/MapService.js');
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

  const configFiles = [];
  for (const cfg of [
    { file: 'css/input.css', type: 'css' },
    { file: 'tailwind.config.js', type: 'config' },
    { file: 'manifest.json', type: 'json' },
  ]) {
    const absPath = path.join(ROOT_DIR, cfg.file);
    if (fs.existsSync(absPath)) {
      configFiles.push({
        file: cfg.file,
        absPath,
        type: cfg.type,
        group: 'Configuração & PWA',
      });
    }
  }

  return [...htmlFiles, ...jsFiles, ...configFiles];
}

// ============================================================================
// Utilitários de parsing & linhas
// ============================================================================

function getLineNumberAt(content, index) {
  let line = 1;
  const limit = Math.min(index, content.length);
  for (let i = 0; i < limit; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

function findFirstLine(content, regex) {
  const m = content.match(regex);
  if (!m || typeof m.index !== 'number') return 1;
  return getLineNumberAt(content, m.index);
}

function normalizeLines(lineList) {
  return Array.from(new Set(lineList.filter((n) => Number.isInteger(n) && n > 0)))
    .sort((a, b) => a - b)
    .slice(0, 8);
}

function parseClassList(tagHtml) {
  if (!tagHtml) return [];
  const doubleMatch = tagHtml.match(/\bclass(?:Name)?\s*=\s*"([^"]*)"/i);
  const singleMatch = tagHtml.match(/\bclass(?:Name)?\s*=\s*'([^']*)'/i);
  const backtickMatch = tagHtml.match(/\bclass(?:Name)?\s*=\s*`([^`]*)`/i);
  const raw =
    (doubleMatch && doubleMatch[1]) ||
    (singleMatch && singleMatch[1]) ||
    (backtickMatch && backtickMatch[1]) ||
    '';
  return raw.trim().split(/\s+/).filter(Boolean);
}

function parseAttr(tagHtml, attrName) {
  if (!tagHtml) return '';
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = tagHtml.match(regex);
  return (m && (m[1] ?? m[2])) || '';
}

function decodeEscapedHtmlPreservingLines(str) {
  return str
    .replace(/\\u003c/gi, '<')
    .replace(/\\u003e/gi, '>')
    .replace(/\\"/g, '"');
}

function extractCssBlock(content, startRegex) {
  const match = startRegex.exec(content);
  if (!match) return null;
  const openBraceIdx = content.indexOf('{', match.index);
  if (openBraceIdx === -1) return null;
  let depth = 0;
  for (let i = openBraceIdx; i < content.length; i++) {
    const ch = content[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return {
          text: content.slice(match.index, i + 1),
          line: getLineNumberAt(content, match.index),
        };
      }
    }
  }
  return {
    text: content.slice(match.index),
    line: getLineNumberAt(content, match.index),
  };
}

// ============================================================================
// Regras de Auditoria (M1 - M8)
// ============================================================================

function auditFile(fileInfo) {
  const content = fs.readFileSync(fileInfo.absPath, 'utf8');
  const lineArray = content.split(/\r?\n/);
  const isHtml = fileInfo.type === 'html';
  const isJs = fileInfo.type === 'js';
  const isRedirect = fileInfo.file === 'index.html';

  const findings = [];
  const addFinding = (dimension, severity, ruleId, count, lines, details) => {
    findings.push({
      file: fileInfo.file,
      dimension,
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
      score: null,
      findingPenalty: 0,
      metrics: {
        lines: lineArray.length,
        tablesCount: 0,
        modalsChecked: 0,
      },
      findings: [],
    };
  }

  let tablesCount = 0;
  let modalsChecked = 0;

  // --------------------------------------------------------------------------
  // M1 — Viewport, Safe-Area, Auth & PWA
  // --------------------------------------------------------------------------
  if (isHtml) {
    const viewportMetaMatch = content.match(
      /<meta\b[^>]*\bname\s*=\s*["']viewport["'][^>]*>/i
    );
    if (!viewportMetaMatch) {
      addFinding(
        'M1',
        'MEDIA',
        'missing-viewport-fit',
        1,
        [1],
        'Tag <meta name="viewport"> ausente; deve conter content="width=device-width, initial-scale=1.0, viewport-fit=cover".'
      );
    } else if (!/viewport-fit\s*=\s*cover/i.test(viewportMetaMatch[0])) {
      addFinding(
        'M1',
        'MEDIA',
        'missing-viewport-fit',
        1,
        [getLineNumberAt(content, viewportMetaMatch.index)],
        '<meta name="viewport"> sem viewport-fit=cover para suporte a safe-area em dispositivos com notch.'
      );
    }

    if (AUTH_HTMLS.has(fileInfo.file)) {
      const bodyMatch = content.match(/<body\b([^<>]{0,1200})>/i);
      if (bodyMatch) {
        const bodyClasses = parseClassList(bodyMatch[0]);
        if (bodyClasses.includes('overflow-hidden') && !bodyClasses.includes('overflow-y-auto')) {
          addFinding(
            'M1',
            'MEDIA',
            'auth-body-overflow-hidden',
            1,
            [getLineNumberAt(content, bodyMatch.index)],
            '<body> de tela de autenticação usa overflow-hidden sem overflow-y-auto, podendo travar rolagem com teclado virtual aberto.'
          );
        }
      }
      if (!/100dvh/i.test(content)) {
        addFinding(
          'M1',
          'BAIXA',
          'auth-missing-dvh',
          1,
          [bodyMatch ? getLineNumberAt(content, bodyMatch.index) : 1],
          'Tela de autenticação sem min-h-[100dvh] / 100dvh (usa apenas min-h-screen / 100vh).'
        );
      }
    }
  }

  if (fileInfo.file === 'manifest.json') {
    let manifestObj = null;
    try {
      manifestObj = JSON.parse(content);
    } catch (e) {
      manifestObj = null;
    }

    const bgColor = manifestObj && manifestObj.background_color ? String(manifestObj.background_color).toLowerCase() : '';
    const themeColor = manifestObj && manifestObj.theme_color ? String(manifestObj.theme_color).toLowerCase() : '';
    const orientation = manifestObj && manifestObj.orientation ? String(manifestObj.orientation).toLowerCase() : '';

    if (bgColor === '#f8fafc' || /"background_color"\s*:\s*"#f8fafc"/i.test(content)) {
      addFinding(
        'M1',
        'BAIXA',
        'manifest-legacy-bg',
        1,
        [findFirstLine(content, /"background_color"/)],
        'manifest.json usa background_color legado (#f8fafc) em vez de #fcf8fa (Executive Precision Opção A).'
      );
    }

    if (themeColor === '#1a73e8' || /"theme_color"\s*:\s*"#1a73e8"/i.test(content)) {
      addFinding(
        'M1',
        'BAIXA',
        'manifest-legacy-theme',
        1,
        [findFirstLine(content, /"theme_color"/)],
        'manifest.json usa theme_color legado (#1a73e8) em vez de #0051d5 (token secondary Opção A).'
      );
    }

    if (orientation === 'portrait' || /"orientation"\s*:\s*"portrait"/i.test(content)) {
      addFinding(
        'M1',
        'MEDIA',
        'manifest-portrait-lock',
        1,
        [findFirstLine(content, /"orientation"/)],
        'manifest.json trava "orientation": "portrait", prejudicando uso em tablets e rotação de mapas/tabelas.'
      );
    }
  }

  // --------------------------------------------------------------------------
  // M2 — Shell Mobile (CSS, Sidebar, Header)
  // --------------------------------------------------------------------------
  if (fileInfo.file === 'css/input.css') {
    if (!/@media\s*\(\s*max-width\s*:\s*1023px\s*\)/i.test(content)) {
      addFinding(
        'M2',
        'ALTA',
        'css-missing-tablet-mq',
        1,
        [lineArray.length],
        'css/input.css sem media query @media (max-width: 1023px) para drawer off-canvas e shell tablet.'
      );
    }
    if (!/@media\s*\(\s*max-width\s*:\s*767px\s*\)/i.test(content)) {
      addFinding(
        'M2',
        'ALTA',
        'css-missing-mobile-mq',
        1,
        [lineArray.length],
        'css/input.css sem media query @media (max-width: 767px) para regras mobile (< 768px).'
      );
    }
    if (!/@media\s*\(\s*max-width\s*:\s*639px\s*\)/i.test(content)) {
      addFinding(
        'M2',
        'MEDIA',
        'css-missing-modal-mq',
        1,
        [lineArray.length],
        'css/input.css sem media query @media (max-width: 639px) para modais fullscreen e bottom sheets.'
      );
    }

    const requiredCssClasses = [
      '.mobile-bottom-nav',
      '.modal-mobile-fullscreen',
      '.modal-mobile-sheet',
      '.table-responsive-scroll',
      '.mobile-map-fullscreen',
    ];
    const missingCssClasses = requiredCssClasses.filter(
      (cls) => !new RegExp(`\\${cls}(?![a-zA-Z0-9_-])`).test(content)
    );
    if (missingCssClasses.length > 0) {
      addFinding(
        'M2',
        'MEDIA',
        'css-missing-mobile-classes',
        missingCssClasses.length,
        [lineArray.length],
        `css/input.css sem classes mobile obrigatórias: ${missingCssClasses.join(', ')}.`
      );
    }
  }

  if (fileInfo.file === 'sidebar.js') {
    if (!/\bopenMobileSidebar\b/.test(content)) {
      addFinding(
        'M2',
        'ALTA',
        'sidebar-missing-mobile-toggle',
        1,
        [findFirstLine(content, /window\.toggleSidebar/)],
        'sidebar.js não define openMobileSidebar() para abertura do drawer mobile (< 1024px).'
      );
    }
    if (!/sidebar-mobile-backdrop/.test(content)) {
      addFinding(
        'M2',
        'MEDIA',
        'sidebar-missing-mobile-backdrop',
        1,
        [findFirstLine(content, /id="sidebar"/)],
        'sidebar.js não renderiza nem gerencia #sidebar-mobile-backdrop.'
      );
    }
    if (!/mobile-bottom-nav/.test(content)) {
      addFinding(
        'M2',
        'ALTA',
        'sidebar-missing-bottom-nav',
        1,
        [findFirstLine(content, /class AppSidebar/)],
        'sidebar.js não renderiza a barra de navegação inferior fixa #mobile-bottom-nav (< 768px).'
      );
    }
    if (!/modal-mobile-fullscreen/.test(content)) {
      addFinding(
        'M2',
        'MEDIA',
        'sidebar-missing-mobile-modal-class',
        1,
        [findFirstLine(content, /garantirModalNovaOSNoDOM/)],
        'sidebar.js não aplica .modal-mobile-fullscreen nos modais globais de Nova OS / Finalizar OS.'
      );
    }

    const oldModalsMatch = content.match(/const\s+oldModals\s*=[\s\S]{0,700}?oldModals\.forEach/);
    if (oldModalsMatch && !/mobile-bottom-nav/.test(oldModalsMatch[0])) {
      addFinding(
        'M2',
        'ALTA',
        'sidebar-oldmodals-missing-bottom-nav-exclusion',
        1,
        [getLineNumberAt(content, oldModalsMatch.index)],
        'Filtro oldModals na navegação SPA de sidebar.js não exclui #mobile-bottom-nav (e/ou backdrops mobile), causando remoção da barra fixa ao trocar de tela.'
      );
    }
  }

  if (fileInfo.file === 'header.js') {
    if (!/\bopenMobileSidebar\b/.test(content)) {
      addFinding(
        'M2',
        'ALTA',
        'header-missing-hamburger-btn',
        1,
        [findFirstLine(content, /id="top-header"/)],
        'header.js não possui botão hambúrguer acionando openMobileSidebar() em telas < 1024px.'
      );
    }

    const searchFixedWidthLines = [];
    for (let idx = 0; idx < lineArray.length; idx++) {
      const lineText = lineArray[idx];
      if (!/\bw-96\b/.test(lineText)) continue;
      if (/notifications-dropdown/i.test(lineText)) continue;
      const hasResponsiveGuard = /\b(?:w-full|max-w-|sm:w-96|md:w-96|lg:w-96)\b/.test(lineText);
      if (!hasResponsiveGuard) {
        searchFixedWidthLines.push(idx + 1);
      }
    }
    if (searchFixedWidthLines.length > 0) {
      addFinding(
        'M2',
        'MEDIA',
        'header-fixed-search-width',
        searchFixedWidthLines.length,
        searchFixedWidthLines,
        'Container de busca no header usa largura fixa w-96 sem w-full / max-w-* / sm:w-96, causando overflow em smartphones.'
      );
    }

    const toastMatch = content.match(/toast\.id\s*=\s*['"]sistema-notificacao-toast['"][\s\S]{0,400}/);
    if (toastMatch && !/(?:bottom-20|sm:bottom-5|md:bottom-5)/.test(toastMatch[0])) {
      addFinding(
        'M2',
        'BAIXA',
        'header-toast-overlap',
        1,
        [getLineNumberAt(content, toastMatch.index)],
        'Toast #sistema-notificacao-toast usa bottom-5 fixo sem offset mobile (bottom-20 sm:bottom-5), podendo colidir com a Bottom Nav.'
      );
    }
  }

  // --------------------------------------------------------------------------
  // M3 — Tabelas Responsivas & Cards Mobile
  // --------------------------------------------------------------------------
  if (isHtml && /<table\b/i.test(content)) {
    const tableRegex = /<table\b/gi;
    const unwrappedTableLines = [];
    let tblMatch;
    while ((tblMatch = tableRegex.exec(content)) !== null) {
      tablesCount++;
      const sliceStart = Math.max(0, tblMatch.index - 600);
      const beforeSlice = content.slice(sliceStart, tblMatch.index);

      const divTagRegex = /<\/?div\b[^>]*>/gi;
      const divStack = [];
      let dm;
      while ((dm = divTagRegex.exec(beforeSlice)) !== null) {
        const tag = dm[0];
        if (/^<\/div/i.test(tag)) {
          if (divStack.length > 0) divStack.pop();
        } else {
          divStack.push(tag);
        }
      }

      const immediateParents = divStack.slice(-2);
      const hasScrollWrapper = immediateParents.some((parentTag) =>
        /\b(?:overflow-x-auto|table-responsive-scroll)\b/.test(parentTag)
      );
      if (!hasScrollWrapper) {
        unwrappedTableLines.push(getLineNumberAt(content, tblMatch.index));
      }
    }

    if (unwrappedTableLines.length > 0) {
      addFinding(
        'M3',
        'ALTA',
        'table-no-scroll-wrapper',
        unwrappedTableLines.length,
        unwrappedTableLines,
        `${unwrappedTableLines.length} tabela(s) <table> sem wrapper imediato com overflow-x-auto ou table-responsive-scroll.`
      );
    }
  }

  if (HEAVY_TABLE_HTMLS.has(fileInfo.file)) {
    if (!/(?:mobile-card-list|data-mobile-view|toggleMobileTableView)/.test(content)) {
      addFinding(
        'M3',
        'MEDIA',
        'missing-mobile-cards',
        1,
        [findFirstLine(content, /<table\b/i)],
        'Tela operacional densa sem suporte a Mobile Card View (mobile-card-list / data-mobile-view / toggleMobileTableView).'
      );
    }
  }

  // --------------------------------------------------------------------------
  // M4 — Modais Mobile Contextuais
  // --------------------------------------------------------------------------
  if (fileInfo.file === 'js/utils/modalManager.js') {
    if (!/\bmodal-open-lock\b/.test(content)) {
      addFinding(
        'M4',
        'MEDIA',
        'modal-manager-no-scroll-lock',
        1,
        [findFirstLine(content, /applyStackZIndexes/)],
        'modalManager.js não aplica a classe modal-open-lock no body quando há modais abertos.'
      );
    }

    const ignoredBlockMatch = content.match(/const\s+IGNORED_IDS\s*=\s*new\s+Set\s*\(\s*\[([\s\S]*?)\]\s*\)/);
    const ignoredBlock = ignoredBlockMatch ? ignoredBlockMatch[1] : '';
    const ignoredLine = ignoredBlockMatch ? getLineNumberAt(content, ignoredBlockMatch.index) : 1;

    if (!/['"]mobile-bottom-nav['"]/.test(ignoredBlock)) {
      addFinding(
        'M4',
        'ALTA',
        'modal-manager-missing-bottom-nav',
        1,
        [ignoredLine],
        "IGNORED_IDS do ModalStackManager não inclui 'mobile-bottom-nav'."
      );
    }
    if (!/['"]sidebar-mobile-backdrop['"]/.test(ignoredBlock)) {
      addFinding(
        'M4',
        'MEDIA',
        'modal-manager-missing-backdrop',
        1,
        [ignoredLine],
        "IGNORED_IDS do ModalStackManager não inclui 'sidebar-mobile-backdrop'."
      );
    }
    if (!/\bresize\b/i.test(content)) {
      addFinding(
        'M4',
        'BAIXA',
        'modal-manager-no-map-resize',
        1,
        [lineArray.length],
        'modalManager.js não dispara resize para instâncias Mapbox ao abrir/redimensionar modais no mobile.'
      );
    }
  }

  if (isHtml || MODAL_JS_FILES.has(fileInfo.file)) {
    const scanContent = isJs ? decodeEscapedHtmlPreservingLines(content) : content;
    const modalTagLines = [];

    const divTagRegex = /<div\b[^<>]{0,1600}>/gi;
    let divMatch;
    while ((divMatch = divTagRegex.exec(scanContent)) !== null) {
      const tagHtml = divMatch[0];
      const classes = parseClassList(tagHtml);
      const id = parseAttr(tagHtml, 'id');

      if (/data-modal-ignore/i.test(tagHtml)) continue;
      if (/(?:dropdown|popover|toast|backdrop|bottom-nav)/i.test(id)) continue;

      const isFixedInset = classes.includes('fixed') && classes.includes('inset-0');
      const isModalOverlay = classes.includes('modal-overlay');
      const hasModalId = /(?:modal|confirm|lightbox|dialog)/i.test(id);

      if ((isFixedInset && hasModalId) || isModalOverlay) {
        modalsChecked++;
        const hasMobileVariant =
          classes.includes('modal-mobile-fullscreen') || classes.includes('modal-mobile-sheet');
        if (!hasMobileVariant) {
          modalTagLines.push(getLineNumberAt(scanContent, divMatch.index));
        }
      }
    }

    if (isJs) {
      const classNameRegex = /\.className\s*=\s*(['"`])([^'"`]*)\1/g;
      let cnMatch;
      while ((cnMatch = classNameRegex.exec(content)) !== null) {
        const clsText = cnMatch[2];
        const tokens = clsText.trim().split(/\s+/);
        if (tokens.includes('fixed') && tokens.includes('inset-0')) {
          const ctxStart = Math.max(0, cnMatch.index - 220);
          const ctxBefore = content.slice(ctxStart, cnMatch.index);
          const idMatches = [...ctxBefore.matchAll(/\.id\s*=\s*(['"`])([^'"`]+)\1/g)];
          const resolvedId = idMatches.length ? idMatches[idMatches.length - 1][2] : '';
          if (/(?:dropdown|popover|toast|backdrop|bottom-nav)/i.test(resolvedId)) continue;
          if (!/(?:modal|confirm|lightbox|dialog)/i.test(resolvedId || ctxBefore)) continue;

          modalsChecked++;
          const hasMobileVariant =
            tokens.includes('modal-mobile-fullscreen') || tokens.includes('modal-mobile-sheet');
          if (!hasMobileVariant) {
            modalTagLines.push(getLineNumberAt(content, cnMatch.index));
          }
        }
      }
    }

    if (modalTagLines.length > 0) {
      addFinding(
        'M4',
        'MEDIA',
        'modal-missing-mobile-variant',
        modalTagLines.length,
        modalTagLines,
        `${modalTagLines.length} overlay(s) de modal sem classe mobile contextual (.modal-mobile-fullscreen ou .modal-mobile-sheet).`
      );
    }

    // Largura fixa rígida em .modal-content (ex.: Abrir.html)
    const modalContentBlock = extractCssBlock(content, /\.modal-content\s*\{/);
    if (
      modalContentBlock &&
      /\bwidth\s*:\s*480px\b/i.test(modalContentBlock.text) &&
      !/(?:max-width\s*:\s*100%|min\(\s*480px)/i.test(modalContentBlock.text)
    ) {
      addFinding(
        'M4',
        'MEDIA',
        'modal-fixed-width',
        1,
        [findFirstLine(modalContentBlock.text, /width\s*:\s*480px/i) + modalContentBlock.line - 1],
        '.modal-content define width: 480px rígido sem min(480px, ...) ou max-width: 100%.'
      );
    }
  }

  if (fileInfo.file === 'js/guards/authGuard.js') {
    const offlineFnMatch = content.match(/renderOfflineOverlay\s*\([^)]*\)\s*\{[\s\S]{0,2500}/);
    if (offlineFnMatch) {
      const block = offlineFnMatch[0];
      const hasDvh = /100dvh/i.test(block);
      const hasTouchTarget = /(?:min-h-\[44px\]|touch-target)/.test(block);
      if (!hasDvh || !hasTouchTarget) {
        addFinding(
          'M4',
          'BAIXA',
          'offline-overlay-mobile',
          1,
          [getLineNumberAt(content, offlineFnMatch.index)],
          'renderOfflineOverlay em authGuard.js sem 100dvh e/ou alvos de toque mínimos (min-h-[44px] / touch-target).'
        );
      }
    }
  }

  // --------------------------------------------------------------------------
  // M5 — Grids Responsivos
  // --------------------------------------------------------------------------
  if (isHtml || isJs) {
    const scanContent = isJs ? decodeEscapedHtmlPreservingLines(content) : content;
    const tagWithClassRegex =
      /<[a-zA-Z][a-zA-Z0-9-]*\b[^<>]*\bclass\s*=\s*(?:"[^"]*"|'[^']*'|`[^`]*`)[^<>]*>/g;
    const nonRespGridLines = [];

    let tm;
    while ((tm = tagWithClassRegex.exec(scanContent)) !== null) {
      const tagHtml = tm[0];
      if (/data-mobile-grid-ok/i.test(tagHtml)) continue;

      const classes = parseClassList(tagHtml);
      if (classes.includes('mobile-bottom-nav')) continue;

      const hasFixedCols = classes.some((c) => /^grid-cols-[3-6]$/.test(c));
      if (!hasFixedCols) continue;

      const hasMobileCols = classes.some((c) => /^grid-cols-[12]$/.test(c));
      if (hasMobileCols) continue;

      const preceding = scanContent.slice(Math.max(0, tm.index - 220), tm.index);
      if (/id\s*=\s*["']mobile-bottom-nav["']/i.test(preceding)) continue;

      nonRespGridLines.push(getLineNumberAt(scanContent, tm.index));
    }

    if (nonRespGridLines.length > 0) {
      addFinding(
        'M5',
        'MEDIA',
        'grid-non-responsive',
        nonRespGridLines.length,
        nonRespGridLines,
        `${nonRespGridLines.length} grid(s) com grid-cols-3..6 fixo sem fallback mobile (grid-cols-1 / grid-cols-2 ou prefixo responsivo).`
      );
    }
  }

  // --------------------------------------------------------------------------
  // M6 — Interações Touch & Hover-Only
  // --------------------------------------------------------------------------
  if (
    fileInfo.file === 'js/controllers/OSController.js' ||
    fileInfo.file === 'js/controllers/MedicaoController.js'
  ) {
    const hasTouchPopover =
      /(?:hover:\s*none|matchMedia\s*\([^)]*hover|click[^;\n]{0,120}audit-global-popover|audit-global-popover[^;\n]{0,120}click|abrirAuditPopoverTouch)/i.test(
        content
      );
    if (!hasTouchPopover) {
      addFinding(
        'M6',
        'MEDIA',
        'hover-only-audit-popover',
        1,
        [findFirstLine(content, /audit-global-popover/)],
        `${fileInfo.file} exibe #audit-global-popover apenas por hover sem fallback de toque/clique para dispositivos touch.`
      );
    }
  }

  if (fileInfo.file === 'js/controllers/FotosController.js') {
    if (!/\btouch-visible\b/.test(content)) {
      addFinding(
        'M6',
        'MEDIA',
        'hover-only-photo-actions',
        1,
        [findFirstLine(content, /group-hover:/)],
        'FotosController.js utiliza ações ocultas até hover sem a classe .touch-visible para telas sensíveis ao toque.'
      );
    }
  }

  if (fileInfo.file === 'js/utils/galeriaFotosModal.js') {
    if (!/\btouchstart\b/.test(content) || !/\btouchend\b/.test(content)) {
      addFinding(
        'M6',
        'MEDIA',
        'gallery-missing-swipe',
        1,
        [findFirstLine(content, /navegarGaleriaFotos/)],
        'galeriaFotosModal.js sem suporte a gesto swipe horizontal (touchstart / touchend).'
      );
    }
  }

  // --------------------------------------------------------------------------
  // M7 — Mapas, Câmera & Split Views
  // --------------------------------------------------------------------------
  if (fileInfo.file === 'Mapa.html') {
    const mainMatch = content.match(/<main\b([^<>]{0,1500})>/i);
    const mainClasses = mainMatch ? parseClassList(mainMatch[0]) : [];
    if (!mainClasses.includes('mobile-map-fullscreen')) {
      addFinding(
        'M7',
        'ALTA',
        'mapa-missing-fullscreen-class',
        1,
        [mainMatch ? getLineNumberAt(content, mainMatch.index) : 1],
        '<main> de Mapa.html sem a classe .mobile-map-fullscreen para adaptação de viewport em < 1024px.'
      );
    }
    if (!/(?:mobile-map|mobile-sheet|mapa-mobile-controls)/i.test(content)) {
      addFinding(
        'M7',
        'MEDIA',
        'mapa-overlay-collision-risk',
        1,
        [mainMatch ? getLineNumberAt(content, mainMatch.index) : 1],
        'Mapa.html sem adaptações/controles mobile dedicados (mobile-map / mobile-sheet), com risco de colisão de overlays sobre o Mapbox.'
      );
    }
  }

  if (fileInfo.file === 'Finalizar.html') {
    const camMatch = content.match(/<div\b[^<>]*id\s*=\s*["']modalCameraInterna["'][^<>]*>/i);
    if (camMatch) {
      const camLine = getLineNumberAt(content, camMatch.index);
      const camClasses = parseClassList(camMatch[0]);
      if (!/100dvh/.test(camMatch[0]) && !camClasses.includes('modal-mobile-fullscreen')) {
        addFinding(
          'M7',
          'MEDIA',
          'camera-missing-dvh',
          1,
          [camLine],
          '#modalCameraInterna em Finalizar.html sem 100dvh nem .modal-mobile-fullscreen.'
        );
      }

      const camSection = content.slice(camMatch.index, camMatch.index + 5000);
      if (!/safe-area-inset/i.test(camSection)) {
        addFinding(
          'M7',
          'BAIXA',
          'camera-missing-safe-area',
          1,
          [camLine],
          '#modalCameraInterna em Finalizar.html sem padding/espaçamento com env(safe-area-inset-*).'
        );
      }
    }
  }

  if (fileInfo.file === 'Controle-Plaquetas.html') {
    const splitMatch = content.match(/<div\b[^<>]*id\s*=\s*["']modal-comparativo-coords["'][^<>]*>/i);
    if (splitMatch) {
      const splitBlock = content.slice(splitMatch.index, splitMatch.index + 6000);
      if (!/comp-mobile-tab/.test(splitBlock) && !/modal-mobile-fullscreen/.test(splitMatch[0])) {
        addFinding(
          'M7',
          'MEDIA',
          'split-modal-missing-mobile-tabs',
          1,
          [getLineNumberAt(content, splitMatch.index)],
          '#modal-comparativo-coords sem abas mobile (comp-mobile-tab) nem .modal-mobile-fullscreen para leitura em smartphone.'
        );
      }
    }
  }

  // --------------------------------------------------------------------------
  // M8 — Anti-Zoom iOS & Tailwind Safelist
  // --------------------------------------------------------------------------
  if (fileInfo.file === 'css/input.css') {
    const mobileBlock = extractCssBlock(content, /@media\s*\(\s*max-width\s*:\s*767px\s*\)/i);
    const hasIosAntiZoom =
      mobileBlock &&
      /font-size\s*:\s*16px/i.test(mobileBlock.text) &&
      /\binput\b/i.test(mobileBlock.text) &&
      /\bselect\b/i.test(mobileBlock.text) &&
      /\btextarea\b/i.test(mobileBlock.text);

    if (!hasIosAntiZoom) {
      addFinding(
        'M8',
        'ALTA',
        'css-missing-ios-antizoom',
        1,
        [mobileBlock ? mobileBlock.line : lineArray.length],
        'css/input.css sem regra anti-zoom iOS (font-size: 16px em input/select/textarea dentro de @media (max-width: 767px)).'
      );
    }

    if (!/\.touch-visible\b/.test(content) || !/@media\s*\(\s*hover\s*:\s*none\s*\)/i.test(content)) {
      addFinding(
        'M8',
        'BAIXA',
        'css-missing-touch-visible',
        1,
        [lineArray.length],
        'css/input.css sem .touch-visible e/ou @media (hover: none) para dispositivos sem cursor.'
      );
    }
  }

  if (fileInfo.file === 'tailwind.config.js') {
    const safelistMatch = content.match(/\bsafelist\s*:\s*\[([\s\S]*?)\]/);
    const safelistText = safelistMatch ? safelistMatch[1] : '';
    const safelistLine = safelistMatch ? getLineNumberAt(content, safelistMatch.index) : 1;

    const missingSafelist = MOBILE_UTILITY_CLASSES.filter(
      (cls) => !new RegExp(`['"\`]${cls}['"\`]`).test(safelistText)
    );

    if (missingSafelist.length > 0) {
      addFinding(
        'M8',
        'ALTA',
        'tailwind-missing-mobile-safelist',
        missingSafelist.length,
        [safelistLine],
        `tailwind.config.js safelist sem ${missingSafelist.length} classe(s) mobile: ${missingSafelist.join(', ')}.`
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

  const score = Math.max(0, 100 - findingPenalty);

  return {
    file: fileInfo.file,
    type: fileInfo.type,
    group: fileInfo.group,
    score,
    findingPenalty,
    metrics: {
      lines: lineArray.length,
      tablesCount,
      modalsChecked,
    },
    findings,
  };
}

// ============================================================================
// Agregação
// ============================================================================

function average(nums) {
  if (!nums.length) return 100;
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
      const dDiff = a.dimension.localeCompare(b.dimension);
      if (dDiff !== 0) return dDiff;
      const fDiff = a.file.localeCompare(b.file);
      if (fDiff !== 0) return fDiff;
      return a.ruleId.localeCompare(b.ruleId);
    });

  const scoredFiles = fileReports.filter((r) => r.score !== null);
  const visualHtmlFiles = fileReports.filter((r) => r.type === 'html' && r.score !== null);
  const jsFiles = fileReports.filter((r) => r.type === 'js' && r.score !== null);
  const configFiles = fileReports.filter(
    (r) => ['css', 'config', 'json'].includes(r.type) && r.score !== null
  );

  const bySeverity = { CRITICA: 0, ALTA: 0, MEDIA: 0, BAIXA: 0 };
  const dimensions = {};
  for (const dim of Object.keys(DIMENSION_LABELS)) {
    dimensions[dim] = {
      label: DIMENSION_LABELS[dim],
      findingsCount: 0,
      bySeverity: { CRITICA: 0, ALTA: 0, MEDIA: 0, BAIXA: 0 },
    };
  }

  for (const f of allFindings) {
    bySeverity[f.severity] = (bySeverity[f.severity] || 0) + 1;
    if (dimensions[f.dimension]) {
      dimensions[f.dimension].findingsCount += 1;
      dimensions[f.dimension].bySeverity[f.severity] += 1;
    }
  }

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
      averageScore: grpScored.length
        ? grpFindings.length === 0
          ? 100
          : average(grpScored.map((r) => r.score))
        : null,
      findingsCount: grpFindings.length,
      bySeverity: grpSev,
    };
  }

  const globalScore =
    allFindings.length === 0 ? 100 : average(scoredFiles.map((r) => r.score));

  return {
    generatedAt: new Date().toISOString(),
    standard: 'Padrão Mobile & Responsividade — Sistema OS',
    formula: {
      base: 100,
      severityPenalties: SEVERITY_PENALTIES,
      fileFormula: 'Math.max(0, 100 - sumPenalties)',
      globalFormula: 'allFindings.length === 0 ? 100 : Number(avg(scoredFiles).toFixed(1))',
      excludedFromAverage: ['index.html'],
    },
    summary: {
      totalFiles: fileReports.length,
      htmlFiles: fileReports.filter((r) => r.type === 'html').length,
      visualHtmlFiles: visualHtmlFiles.length,
      jsFiles: jsFiles.length,
      configFiles: configFiles.length,
      globalScore,
      averageScoreHtml:
        visualHtmlFiles.every((r) => r.findings.length === 0)
          ? 100
          : average(visualHtmlFiles.map((r) => r.score)),
      averageScoreJs:
        jsFiles.every((r) => r.findings.length === 0)
          ? 100
          : average(jsFiles.map((r) => r.score)),
      averageScoreConfig:
        configFiles.every((r) => r.findings.length === 0)
          ? 100
          : average(configFiles.map((r) => r.score)),
      totalFindings: allFindings.length,
      bySeverity,
      byGroup,
    },
    dimensions,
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
  const { summary, dimensions, files, findings } = report;
  const lines = [];

  lines.push('======================================================================================');
  lines.push(' AUDITORIA MOBILE & RESPONSIVIDADE — SISTEMA OS (docs/PADRAO_MOBILE.md)');
  lines.push('======================================================================================');
  lines.push(
    ` Arquivos varridos: ${summary.totalFiles} (${summary.htmlFiles} HTMLs [${summary.visualHtmlFiles} visuais + 1 redirect] | ${summary.jsFiles} JS UI | ${summary.configFiles} Config/PWA)`
  );
  lines.push(
    ` Score Global: ${summary.globalScore}/100  |  HTMLs: ${summary.averageScoreHtml}/100  |  JS UI: ${summary.averageScoreJs}/100  |  Config/PWA: ${summary.averageScoreConfig}/100`
  );
  lines.push(
    ` Achados (${summary.totalFindings}): CRITICA=${summary.bySeverity.CRITICA}  ALTA=${summary.bySeverity.ALTA}  MEDIA=${summary.bySeverity.MEDIA}  BAIXA=${summary.bySeverity.BAIXA}`
  );
  lines.push('');

  lines.push('--- TOTAIS POR DIMENSÃO (M1–M8) -------------------------------------------------------');
  for (const dim of Object.keys(DIMENSION_LABELS)) {
    const d = dimensions[dim];
    lines.push(
      `  ${pad(d.label, 46)} ${pad(d.findingsCount, 4, true)} achado(s)  (C=${d.bySeverity.CRITICA} A=${d.bySeverity.ALTA} M=${d.bySeverity.MEDIA} B=${d.bySeverity.BAIXA})`
    );
  }
  lines.push('');

  lines.push('--- PLACAR POR ARQUIVO ---------------------------------------------------------------');
  lines.push(
    ` ${pad('Arquivo', 36)} ${pad('Grupo', 21)} ${pad('Score', 6, true)} ${pad('Pen.', 5, true)} ${pad('C/A/M/B', 11, true)}`
  );
  lines.push(' ' + '-'.repeat(85));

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
    const penStr = f.score === null ? '-' : `-${f.findingPenalty}`;
    lines.push(
      ` ${pad(f.file, 36)} ${pad(f.group, 21)} ${pad(scoreStr, 6, true)} ${pad(penStr, 5, true)} ${pad(camb, 11, true)}`
    );
  }
  lines.push('');

  lines.push(`--- ACHADOS DETALHADOS (${findings.length}) ---------------------------------------------------------`);
  if (findings.length === 0) {
    lines.push('  Nenhum achado identificado. Conformidade Mobile 100/100.');
  } else {
    for (const f of findings) {
      const lineStr = f.lines.length ? `L${f.lines.join(', L')}` : '-';
      lines.push(`  [${f.severity}] ${f.file} | ${f.dimension}/${f.ruleId} (${f.count}x) | ${lineStr}`);
      lines.push(`      -> ${f.details}`);
    }
  }
  lines.push('======================================================================================');

  return lines.join('\n');
}

function formatMarkdownReport(report) {
  const { summary, dimensions, files, findings, generatedAt } = report;
  const md = [];

  md.push('# Auditoria Mobile & Responsividade — Sistema OS');
  md.push('');
  md.push('- **Padrão de Referência:** `docs/PADRAO_MOBILE.md` e `docs/DESIGN.md`');
  md.push(`- **Gerado em:** \`${generatedAt}\``);
  md.push(
    `- **Escopo varrido:** ${summary.totalFiles} arquivos (${summary.visualHtmlFiles} HTMLs visuais, 1 redirect \`index.html\`, ${summary.jsFiles} módulos JS de UI, ${summary.configFiles} arquivos de Configuração/PWA)`
  );
  md.push('');
  md.push('## Fórmula Determinística de Score (0–100)');
  md.push('');
  md.push('Cada arquivo avaliado (exceto `index.html`, com `score: null`) recebe um score de `0` a `100`:');
  md.push('');
  md.push('1. **Base inicial:** `100` pontos.');
  md.push('2. **Penalidade por achado (`findingPenalty`):** aplicada por regra violada no arquivo:');
  md.push('   - `CRITICA`: `-15` pontos');
  md.push('   - `ALTA`: `-10` pontos');
  md.push('   - `MEDIA`: `-5` pontos');
  md.push('   - `BAIXA`: `-2` pontos');
  md.push('3. **Score do arquivo:** `Math.max(0, 100 - sumPenalties)`.');
  md.push('4. **Score global:** média simples dos arquivos pontuados com 1 casa decimal (`100` exato se `0` achados).');
  md.push('');
  md.push('## Resumo Executivo');
  md.push('');
  md.push('| Indicador | Valor |');
  md.push('| :--- | ---: |');
  md.push(`| Score Global (arquivos pontuados) | **${summary.globalScore}/100** |`);
  md.push(`| Média HTMLs Visuais (${summary.visualHtmlFiles} páginas) | **${summary.averageScoreHtml}/100** |`);
  md.push(`| Média Módulos JS UI (${summary.jsFiles} arquivos) | **${summary.averageScoreJs}/100** |`);
  md.push(`| Média Configuração & PWA (${summary.configFiles} arquivos) | **${summary.averageScoreConfig}/100** |`);
  md.push(`| Total de Achados | **${summary.totalFindings}** |`);
  md.push(
    `| Severidade — CRITICA / ALTA / MEDIA / BAIXA | ${summary.bySeverity.CRITICA} / ${summary.bySeverity.ALTA} / ${summary.bySeverity.MEDIA} / ${summary.bySeverity.BAIXA} |`
  );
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
  md.push('### Métricas por Dimensão (M1–M8)');
  md.push('');
  md.push('| Dimensão | Achados | Crítica | Alta | Média | Baixa |');
  md.push('| :--- | ---: | ---: | ---: | ---: | ---: |');
  for (const dim of Object.keys(DIMENSION_LABELS)) {
    const d = dimensions[dim];
    md.push(
      `| ${d.label} | ${d.findingsCount} | ${d.bySeverity.CRITICA} | ${d.bySeverity.ALTA} | ${d.bySeverity.MEDIA} | ${d.bySeverity.BAIXA} |`
    );
  }
  md.push('');
  md.push('## Placar Completo por Arquivo');
  md.push('');
  md.push('| Arquivo | Grupo | Score | Penalidade | Linhas | Tabelas | Modais | C / A / M / B |');
  md.push('| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :---: |');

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
    const penStr = f.score === null ? '-' : `-${f.findingPenalty}`;
    md.push(
      `| \`${f.file}\` | ${f.group} | ${scoreStr} | ${penStr} | ${f.metrics.lines} | ${f.metrics.tablesCount} | ${f.metrics.modalsChecked} | ${sevCounts.CRITICA} / ${sevCounts.ALTA} / ${sevCounts.MEDIA} / ${sevCounts.BAIXA} |`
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
        `| \`${fd.file}\` | ${fd.dimension} | \`${fd.ruleId}\` | ${fd.count} | ${lineStr} | ${safeDetails} |`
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
      `Relatório Markdown gravado em: ${resolvedOutput} (${report.summary.totalFiles} arquivos, ${report.summary.totalFindings} achados, score global ${report.summary.globalScore}/100).`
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
