---
name: "Executive Precision — Opção A"
colors:
  surface: '#fcf8fa'
  surface-dim: '#dcd9db'
  surface-bright: '#fcf8fa'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f6f3f5'
  surface-container: '#f0edef'
  surface-container-high: '#eae7e9'
  surface-container-highest: '#e4e2e4'
  on-surface: '#1b1b1d'
  on-surface-variant: '#45464d'
  inverse-surface: '#303032'
  inverse-on-surface: '#f3f0f2'
  outline: '#76777d'
  outline-variant: '#c6c6cd'
  surface-tint: '#565e74'
  primary: '#000000'
  on-primary: '#ffffff'
  primary-container: '#131b2e'
  on-primary-container: '#7c839b'
  inverse-primary: '#bec6e0'
  secondary: '#0051d5'
  on-secondary: '#ffffff'
  secondary-container: '#316bf3'
  on-secondary-container: '#fefcff'
  tertiary: '#000000'
  on-tertiary: '#ffffff'
  tertiary-container: '#0b1c30'
  on-tertiary-container: '#75859d'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dae2fd'
  primary-fixed-dim: '#bec6e0'
  on-primary-fixed: '#131b2e'
  on-primary-fixed-variant: '#3f465c'
  secondary-fixed: '#dbe1ff'
  secondary-fixed-dim: '#b4c5ff'
  on-secondary-fixed: '#00174b'
  on-secondary-fixed-variant: '#003ea8'
  tertiary-fixed: '#d3e4fe'
  tertiary-fixed-dim: '#b7c8e1'
  on-tertiary-fixed: '#0b1c30'
  on-tertiary-fixed-variant: '#38485d'
  background: '#fcf8fa'
  on-background: '#1b1b1d'
  surface-variant: '#e4e2e4'
  success: '#047857'
  on-success: '#ffffff'
  success-container: '#d1fae5'
  on-success-container: '#065f46'
  warning: '#b45309'
  on-warning: '#ffffff'
  warning-container: '#fef3c7'
  on-warning-container: '#92400e'
  special: '#6d28d9'
  on-special: '#ffffff'
  special-container: '#f3e8ff'
  on-special-container: '#5b21b6'
  govbr-blue: '#1351B4'
  govbr-blue-dark: '#0C326F'
  govbr-yellow: '#FFCD07'
typography:
  headline-lg:
    fontFamily: Inter
    fontSize: 30px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 28px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.05em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
  data-tabular:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  2xl: 1rem
  full: 9999px
spacing:
  unit: 4px
  container-padding: 24px
  gutter: 16px
  card-gap: 20px
  sidebar-width: 260px
  max-width-content: 1440px
---

# Design System — Executive Precision (Opção A)

Este documento é a **Fonte Única de Verdade (Single Source of Truth)** da linguagem visual, tokens de design, componentes, layout e governança de interface do **Sistema OS**. Toda nova tela, modal, componente HTML/JS ou ajuste em `tailwind.config.js` e `css/input.css` deve seguir estritamente as especificações descritas aqui.

---

## 1. Identidade e Princípios ("Executive Precision")

O sistema atende a um **ambiente administrativo e operacional de alta densidade de dados**, onde clareza visual, previsibilidade e agilidade na leitura de Ordens de Serviço (OS), medições, rotas e auditorias são prioritárias.

- **Personalidade Visual:** Autoritária, sistemática, corporativa e funcional. O uso de superfícies neutras levemente aquecidas (`#fcf8fa`) combinadas com texto de alto contraste (`#1b1b1d`), acento institucional escuro (`#131b2e` / `#000000`) e azul de ação preciso (`#0051d5`) reduz a fadiga visual em jornadas longas.
- **Hierarquia Limpa:** Agrupamento lógico por cartões, tipografia escalonada e espaçamentos consistentes evitam sobrecarga cognitiva mesmo em tabelas extensas.
- **Elevação e Profundidade:**
  - **Nível 0 (Canvas):** Fundo base da aplicação (`bg-background`, `#fcf8fa`), opcionalmente combinado com `.app-canvas` nas telas internas.
  - **Nível 1 (Cards e Superfícies de Trabalho):** Contêineres principais com fundo branco puro (`bg-surface-container-lowest`, `#ffffff`), borda de 1px em `border-outline-variant` (`#c6c6cd`) e sombra suave (`shadow-sm`).
  - **Nível 2 (Dropdowns, Popovers e Modais):** Elementos flutuantes com sombra pronunciada (`shadow-xl` / `shadow-2xl`) e fundo `bg-surface-container-lowest` para destacar foco e separação da grade base.
  - **Interações em Linhas e Listas:** Estados de `hover` devem usar realce sutil de superfície (`hover:bg-surface-container-low`, `#f6f3f5`), evitando alterações de sombra que causem instabilidade visual.

---

## 2. Paleta Oficial (Opção A) e Tabela de Migração ("De -> Para")

A paleta oficial do Sistema OS é baseada exclusivamente nos tokens semânticos definidos no YAML frontmatter acima (**Opção A**). As classes genéricas antigas do Tailwind (`slate-*`, `gray-*`, `blue-*`, `red-*`) **não** são o padrão do sistema e devem ser substituídas pelos tokens oficiais durante a criação ou manutenção de telas.

### Papéis Principais da Paleta
- **Superfícies (`background` `#fcf8fa`, `surface-container-lowest` `#ffffff`, `surface-container-low` `#f6f3f5`, `surface-container` `#f0edef`, `surface-container-high` `#eae7e9`):** Estruturam planos e estados de hover sem ruído.
- **Texto e Contorno (`on-surface` `#1b1b1d`, `on-surface-variant` `#45464d`, `outline` `#76777d`, `outline-variant` `#c6c6cd`):** Garantem leitura nítida e divisórias sutis.
- **Primária (`primary` `#000000`, `primary-container` `#131b2e`):** Acento institucional de autoridade, cabeçalhos estruturais, sidebar e ações primárias neutras/executivas.
- **Secundária (`secondary` `#0051d5`, `secondary-container` `#316bf3`, `secondary-fixed` `#dbe1ff`):** Azul de ação reservado para botões principais interativos, links, foco de inputs e estados ativos.
- **Feedback Semântico (`success` `#047857`, `warning` `#b45309`, `error` `#ba1a1a`, `special` `#6d28d9`):** Reservado estritamente para status de OS, alertas, validações e fluxos especiais.

### Tabela de Migração ("De -> Para")

| Classe Legada (Evitar) | Token / Classe Oficial (Usar) |
| :--- | :--- |
| `bg-slate-50` | `bg-background` |
| `bg-white` | `bg-surface-container-lowest` |
| `bg-slate-100` / `bg-gray-100` | `bg-surface-container-low` ou `bg-surface-container` |
| `bg-slate-200` / `bg-gray-200` | `bg-surface-container-high` |
| `border-slate-200` / `border-gray-200` / `border-slate-300` | `border-outline-variant` |
| `text-slate-900` / `text-gray-900` / `text-black` | `text-on-surface` |
| `text-slate-500` / `text-slate-600` / `text-gray-500` / `text-gray-600` | `text-on-surface-variant` |
| `bg-blue-600` / `bg-blue-700` | `bg-secondary` / `hover:bg-secondary-container` |
| `text-blue-600` / `text-blue-700` | `text-secondary` |
| `bg-red-*` / `text-red-*` / `border-red-*` | `error` / `error-container` / `on-error-container` (ou `rose-*` apenas onde legado; é **proibido** misturar `red-*` e `rose-*` no mesmo arquivo) |
| `bg-emerald-*` / `text-emerald-*` | `success` / `success-container` / `on-success-container` (quando semântico de status) |
| `bg-amber-*` / `text-amber-*` | `warning` / `warning-container` / `on-warning-container` (quando semântico de status) |
| `bg-purple-*` / `text-purple-*` | `special` / `special-container` / `on-special-container` (quando semântico de status) |

> **Nota sobre Backdrops de Modais (Exceção Controlada):** O backdrop escuro oficial de modais é `bg-slate-900/60 backdrop-blur-md` (compatível com [PADRAO_MODAIS_E_ZINDEX.md](PADRAO_MODAIS_E_ZINDEX.md)). As variantes `bg-slate-900/50`, `bg-slate-900/75` e `bg-slate-950/80` são permitidas **exclusivamente** em overlays/modais.

> **Nota sobre Tokens de Marca Externa (DSgov / gov.br):** Os tokens `govbr-blue` (`#1351B4`), `govbr-blue-dark` (`#0C326F`) e `govbr-yellow` (`#FFCD07`) são exclusivos da identidade oficial da marca **gov.br (DSgov)** e devem ser utilizados exclusivamente no fluxo de autenticação cidadã (`Login.html` e `callback-govbr.html`).

---

## 3. Mapa Semântico de Status de OS

Badges e indicadores de situação de Ordens de Serviço e fluxos operacionais devem usar a padronização semântica abaixo para garantir leitura imediata entre todas as telas:

| Status / Contexto | Tokens Semânticos | Classe Oficial | Observação |
| :--- | :--- | :--- | :--- |
| **Aberta** | `secondary` / `secondary-fixed` | `.badge-info` | OS recém-registrada ou disponível para atendimento |
| **Pendente / Bloqueada** | `surface-container-high` / `on-surface-variant` | `.badge-neutral` | Aguardando triagem, aprovação ou desbloqueio |
| **Em Andamento / Em Rota** | `secondary` / `warning` | `.badge-info` ou `.badge-warning` | Execução ativa em campo ou deslocamento em rota |
| **Concluída / Aprovada** | `success` / `success-container` | `.badge-success` | Serviço finalizado, validado ou aprovado em medição |
| **Atrasada / Glosa / Erro** | `error` / `error-container` | `.badge-error` | Prazo vencido, glosa aplicada ou falha crítica |
| **Prorrogada / Atenção / Parcial** | `warning` / `warning-container` | `.badge-warning` | Prazo estendido, alerta operacional ou execução parcial |
| **Cancelada / Desconsiderada** | `surface-container-high` + `line-through` ou `error-container` | `.badge-neutral` (com `line-through`) ou `.badge-error` | Escolher conforme o contexto (cancelamento neutro vs. rejeição crítica) |
| **Reavaliação / Praça** | `special` / `special-container` | `.badge-special` | Fluxos de reavaliação técnica ou OS de praças |

---

## 4. Tipografia e Hierarquia de Títulos

A única família tipográfica oficial do sistema é **Inter** (`font-sans` e `font-body-md`).

### Escala Tipográfica Oficial
- **`headline-lg`** (`30px` / `36px`, peso `700`, `letter-spacing: -0.02em`): Títulos principais de destaque ou números grandes de KPI.
- **`headline-md`** (`24px` / `32px`, peso `600`, `letter-spacing: -0.01em`): Títulos de página (`.page-title`) e seções principais.
- **`headline-sm`** (`18px` / `28px`, peso `600`): Títulos de cards, modais e seções internas (`.section-title`).
- **`body-lg`** (`16px` / `24px`, peso `400`): Texto de apoio destacado e descrições introdutórias.
- **`body-md`** (`14px` / `20px`, peso `400`): Texto padrão da interface (`font-body-md`).
- **`label-md`** (`12px` / `16px`, peso `600`, `letter-spacing: 0.05em`): Rótulos de campos, botões compactos e cabeçalhos de tabela em caixa alta.
- **`label-sm`** (`11px` / `14px`, peso `500`): Badges, metadados secundários e micro-rótulos.
- **`data-tabular`** (`14px` / `20px`, peso `500`): Valores numéricos alinhados em tabelas e listagens.

### Regras Obrigatórias de Hierarquia
1. **Exatamente um `<h1>` por página:**
   - **Telas internas:** usar a classe `.page-title`.
   - **Telas de autenticação (`Login.html`, `Login-Servidor.html`, `Cadastro.html`, `callback-govbr.html`):** usar `text-2xl font-bold tracking-tight text-on-surface`.
2. **Subtítulo da página:** usar `.page-subtitle` logo abaixo do `<h1>`.
3. **Títulos de seção (`<h2>`):** usar `.section-title`.
4. **Alinhamento Numérico:** todos os números em KPIs, tabelas, contadores, valores monetários e protocolos numéricos devem usar `tabular-nums` (ex.: `font-data-tabular tabular-nums`).

---

## 5. Layout, Shell e Responsividade

O layout adota o modelo **Híbrido Fixo-Fluido**: a barra lateral possui largura fixa de `260px` (`sidebar-width: 260px`), o conteúdo interno respeita largura máxima de leitura de `1440px` (`max-width-content: 1440px`), utilizando grade de 12 colunas quando aplicável e ritmo espacial múltiplo de `4px` (`unit: 4px`, `container-padding: 24px`, `gutter: 16px`, `card-gap: 20px`).

> **Responsividade & Mobile (`< 1024px`):** O layout desktop (`>= 1024px`) permanece integralmente preservado; para breakpoints mobile/tablet, navegação por Drawer + Bottom Navigation Bar, visualização padrão em Cards Mobile (`Cards | Tabela`), modais Fullscreen/Bottom Sheet, `viewport-fit=cover`, `100dvh`, safe-areas e regras touch/anti-zoom iOS, consulte [PADRAO_MOBILE.md](PADRAO_MOBILE.md).

### Raios de Borda (`rounded`)
- `sm`: `0.125rem` (2px)
- `DEFAULT`: `0.25rem` (4px) — chips pequenos e controles internos
- `md`: `0.375rem` (6px) — inputs compactos e botões secundários
- `lg`: `0.5rem` (8px) — botões padrão, inputs e cards compactos
- `xl`: `0.75rem` (12px) — cards principais, tabelas e dropdowns
- `2xl`: `1rem` (16px) — modais e painéis elevados
- `full`: `9999px` — badges de status (`.badge-pill`) e avatares

### Classes Obrigatórias por Tipo de Tela

1. **Telas internas com `sidebar.js` + `header.js`:**
   - **`<body>`:**
     ```text
     bg-background font-body-md text-on-surface antialiased overflow-hidden relative sidebar-collapsed
     ```
     *(Opcional: adicionar `app-canvas` para o gradiente sutil de fundo.)*
   - **`<main id="main-content">`:**
     ```text
     ml-[260px] mt-16 p-container-padding h-[calc(100vh-64px)] overflow-y-auto overflow-x-hidden w-[calc(100%-260px)] transition-all duration-300 relative z-0
     ```

2. **Formulários standalone / embutidos em iframe (`Abrir.html`, `Finalizar.html`):**
   - **`<body>`:**
     ```text
     bg-background font-body-md text-on-surface antialiased
     ```
     *(Não forçar `app-canvas` no `body` desses formulários para não quebrar o contraste quando exibidos dentro de modais/iframes.)*

3. **Telas de autenticação (`Login.html`, `Login-Servidor.html`, `Cadastro.html`, `callback-govbr.html`):**
   - **`<body>`:**
     ```text
     bg-background font-body-md text-on-surface antialiased min-h-screen flex items-center justify-center relative overflow-hidden p-4
     ```

---

## 6. Catálogo de Componentes Oficiais (`css/input.css`)

Os componentes reutilizáveis da interface são centralizados em `css/input.css` (compilados para `css/tailwind.min.css`). É proibido recriar estilos equivalentes com combinações ad-hoc repetidas quando houver classe oficial no catálogo.

### 22 Classes de Componentes Oficiais

| Classe | Categoria | Uso e Comportamento |
| :--- | :--- | :--- |
| `.btn-primary` | Botão | Ação principal da tela ou formulário (`bg-secondary`, texto `on-secondary`, hover `secondary-container`) |
| `.btn-secondary` | Botão | Ação secundária neutra (`bg-surface-container-lowest`, borda `outline-variant`, texto `on-surface`) |
| `.btn-ghost` | Botão | Ação terciária discreta em barras de ferramentas, cabeçalhos e tabelas |
| `.btn-danger` | Botão | Ação destrutiva ou crítica (exclusão, bloqueio, glosa) usando tokens `error` |
| `.btn-success` | Botão | Ação de confirmação positiva, aprovação ou conclusão usando tokens `success` |
| `.card-surface` | Superfície | Cartão Nível 1 (`bg-surface-container-lowest`, borda `outline-variant`, `rounded-xl`, sombra suave) |
| `.kpi-card` | Superfície | Cartão de indicador numérico com suporte a `tabular-nums`, rótulo e variação de tendência |
| `.input-field` | Formulário | Campo de texto/select padrão com borda `outline-variant`, foco `secondary` e fundo `surface-container-lowest` |
| `.label-field` | Formulário | Rótulo visível posicionado acima de `.input-field` com tipografia `label-md` |
| `.badge-pill` | Badge | Base estrutural em formato pílula (`rounded-full`, `label-sm`) para indicadores de status |
| `.badge-success` | Badge | Variante semântica de sucesso (`success-container` / `on-success-container`) |
| `.badge-warning` | Badge | Variante semântica de atenção/prorrogação (`warning-container` / `on-warning-container`) |
| `.badge-error` | Badge | Variante semântica de erro/atraso/glosa (`error-container` / `on-error-container`) |
| `.badge-info` | Badge | Variante semântica informativa/aberta (`secondary-fixed` / `on-secondary-fixed-variant`) |
| `.badge-neutral` | Badge | Variante neutra/pendente (`surface-container-high` / `on-surface-variant`) |
| `.badge-special` | Badge | Variante para reavaliação ou fluxo de praças (`special-container` / `on-special-container`) |
| `.page-title` | Tipografia | Título principal `<h1>` das telas internas |
| `.page-subtitle` | Tipografia | Subtítulo descritivo posicionado abaixo de `.page-title` |
| `.section-title` | Tipografia | Título de seção `<h2>` dentro de páginas e cards |
| `.table-card` | Tabela | Contêiner Nível 1 para tabelas administrativas com borda `outline-variant` e rolagem controlada |
| `.table-head-cell` | Tabela | Estilo padrão das células `<th>` em cabeçalhos de tabela |
| `.app-canvas` | Layout | Gradiente sutil de fundo para telas internas de dashboard |

### Utilitários Globais Complementares
Além das 22 classes de componentes acima, `css/input.css` mantém os utilitários globais compartilhados do sistema:
- `.sidebar-collapsed`: Estado recolhido da barra lateral e ajuste correspondente do `<main id="main-content">`.
- `.resizer`: Alça de redimensionamento de colunas em tabelas administrativas.
- `.mapboxgl-marker` e `.marker-anchor-center`: Padronização de marcadores e ancoragem no Mapbox GL.
- `.custom-scrollbar`: Barra de rolagem discreta e consistente para painéis e listas densas.
- `.smart-search-mark`: Destaque de termos encontrados na busca inteligente.

---

## 7. Tabelas, Modais e Overlays

- **Tabelas e Filtros no Cabeçalho:** Todas as tabelas administrativas devem incorporar seus filtros diretamente nos cabeçalhos de coluna (`<th>`) com dropdowns flutuantes renderizados via portal em `document.body`. Nunca criar barras soltas de filtros acima da tabela. Consulte [BOAS_PRATICAS_TABELAS_FILTROS.md](BOAS_PRATICAS_TABELAS_FILTROS.md).
- **Modais, Empilhamento e Tecla ESC:** Todos os modais devem ser filhos diretos de `<body>`, respeitar a escala oficial de `z-index`, ser gerenciados pelo `ModalStackManager` (tecla `ESC` fechando apenas o modal do topo) e adotar o padrão visual único compartilhado por `systemDialog.js` e `confirmModal.js`. Consulte [PADRAO_MODAIS_E_ZINDEX.md](PADRAO_MODAIS_E_ZINDEX.md).

---

## 8. Assets, Fontes e CSS Global

1. **Proibição de `<style>` inline duplicado:** É proibido manter blocos `<style>` repetidos dentro de arquivos `.html` para redefinir `.material-symbols-outlined`, `.sidebar-collapsed`, `.resizer` e `.mapboxgl-marker`. Essas regras pertencem exclusivamente ao CSS global (`css/input.css` -> `css/tailwind.min.css`).
2. **Ícones Material Symbols:** Carregar exclusivamente o asset local `fonts/material-symbols.css`. É proibido incluir `<link>` duplicado do Google Fonts para `Material+Symbols+Outlined`.
3. **Mapas:** Padronizar todas as telas com mapa para **Mapbox GL JS `v3.1.2`**. Não manter ou introduzir dependências residuais do Leaflet.
4. **Cache-busting obrigatório:** Toda referência ao bundle compilado deve incluir query string de versão atualizada: `css/tailwind.min.css?v=XX`.

---

## 9. Governança e Auditoria

Após qualquer alteração em `tailwind.config.js`, `css/input.css` ou na marcação visual/classes de arquivos `.html` e `.js`, é obrigatório compilar o CSS e executar o script de auditoria do Design System:

```bash
# 1. Recompilar o bundle Tailwind minificado
npm run build:css

# 2. Executar auditoria de conformidade visual e estrutural
node scripts/audit-design.js

# 3. Executar auditoria de conformidade mobile e responsividade
node scripts/audit-mobile.js

# Formatos alternativos de saída do relatório de auditoria
node scripts/audit-design.js --json
node scripts/audit-design.js --markdown docs/AUDITORIA_DESIGN.md
node scripts/audit-mobile.js --markdown docs/AUDITORIA_MOBILE.md
```

Qualquer regressão de tokens legados, blocos `<style>` proibidos, múltiplos `<h1>`, fontes duplicadas ou divergência de layout identificada pelo auditor deve ser corrigida antes da conclusão da entrega.
