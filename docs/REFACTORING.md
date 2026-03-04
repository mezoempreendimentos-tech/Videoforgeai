# VideoForge AI — REFACTORING.md
## Sprint 4: Redesenho Completo da Interface

---

## Resumo das Mudanças

Este sprint realizou um **redesenho completo** da interface VideoForge AI com foco em:
- UI/UX profissional mobile-first
- Funcionalidade real (todos os botões e interações operacionais)
- Sistema de público-alvo integrado ao pipeline
- Seleção visual de APIs com type guards
- Simulação completa de workflow

---

## Arquivos Novos (Sprint 4)

| Arquivo | Tamanho | Função |
|---------|---------|--------|
| `index.html` | redesenhado | Shell SPA completo com 5 views |
| `styles.css` | redesenhado | Design system mobile-first completo |
| `app.js` | novo | Controlador SPA: navegação, formulários, eventos |
| `mock-data.js` | novo | Catálogo de 20 APIs + 6 projetos + presets |
| `audience-selector.js` | novo | Sistema de público-alvo com theming dinâmico |
| `api-manager-ui.js` | novo | Gerenciador visual de APIs com type guards |
| `responsive-components.js` | novo | Biblioteca de componentes: toasts, modais, pipeline |
| `workflow-simulation.js` | novo | Motor de simulação das 7 etapas |

---

## Arquivos Removidos / Substituídos

| Arquivo antigo | Substituto | Motivo |
|---------------|------------|--------|
| `main.js` (Sprint 1) | `app.js` | Refatoração completa para SPA |
| `agents.js` (Sprint 1) | Parte de `mock-data.js` | Simplificado para catálogo de APIs |
| `workflow.js` (Sprint 1) | `workflow-simulation.js` | Novo motor com simulação real |
| `prompts.js` (Sprint 1) | `mock-data.js` | Integrado aos exemplos |

---

## Arquitetura SPA (Nova)

### Modelo de Páginas (Views)

```
#home          → Dashboard com projetos + status APIs
#new-project   → Formulário de criação completo
#workflow      → Execução em tempo real + log
#project-detail → Detalhes de projeto específico
#api-settings  → Status de APIs + chaves de config
```

### Fluxo de Dados

```
VF_APIS (mock-data.js)
  ↓
APIManagerUI (seleção por tarefa com type guards)
  ↓
VFApp.formState (estado do formulário)
  ↓
WorkflowSimulation.start(config, autoMode)
  ↓
VFComponents (toasts, modais, pipeline, log)
```

### Separação de Responsabilidades

| Módulo | Responsabilidade |
|--------|-----------------|
| `mock-data.js` | Dados estáticos: APIs, projetos, presets, exemplos |
| `audience-selector.js` | Seleção de público + theming CSS dinâmico |
| `api-manager-ui.js` | Cards de API, modal de seleção, type guards, status |
| `workflow-simulation.js` | Estado do workflow, steps, eventos, localStorage |
| `responsive-components.js` | UI reutilizável: toasts, modais, cards, pipeline |
| `app.js` | Roteamento SPA, formulários, binding de eventos |

---

## Sistema de Público-Alvo

### Impacto no fluxo

Selecionar o público-alvo modifica:
1. **CSS variables** — paleta de cores muda em tempo real
2. **Modificadores de prompt** — injetados na Etapa 1 (Processamento)
3. **Estilos artísticos** — lista de estilos disponíveis para imagens
4. **Restrições de conteúdo** — palavras/temas bloqueados automaticamente
5. **Fundo da seção hero** — gradiente contextual por audiência

| Audiência | Paleta | Estilos | Restrições |
|-----------|--------|---------|-----------|
| Crianças (4-12) | Laranja + âmbar | Cartoon, aquarela, Ghibli | 5 categorias |
| Adolescentes (13-18) | Índigo + violeta | Anime, cyberpunk, manga | 3 categorias |
| Adultos (18+) | Violeta + padrão | Fotorrealista, cinematográfico | Nenhuma |

---

## Type Guards de API

O sistema implementa validação em **duas camadas**:

### Camada 1 — `api-manager-ui.js` (frontend)

```javascript
// Quando o usuário tenta selecionar uma API incompatível:
const hasCompatibleType = api.type.some(t => taskDef.allowed.includes(t));
if (!hasCompatibleType) {
  VFComponents.toast(`❌ ${api.name} não é compatível com ${taskDef.label}`, 'error');
  return;
}
```

### Camada 2 — Modal de seleção

O modal de seleção de API **filtra automaticamente** APIs incompatíveis pelo tipo:

```
Etapa: Geração de Imagens
  allowed: ['image']
  
  ✓ Mostra: Imagen 3, DALL-E 3, SDXL, Flux Schnell
  ✕ Oculta: ElevenLabs (tts), Mureka (music), Gemini (text), Runway (video)
```

### Mapa completo de tipos

| Etapa | Tipos permitidos | Tipos proibidos |
|-------|-----------------|-----------------|
| Processamento de Prompt | text, multimodal, search | image, video, tts, music |
| Storyboard | text, multimodal | image, video, tts, music |
| Geração de Imagens | image | text, video, tts, music |
| Animação | video | text, image, tts, music |
| Narração | tts | text, image, video, music |
| Música | music | text, image, video, tts |
| Compilação | local | (nenhum — sempre FFmpeg) |

---

## Simulação de Workflow

### Estados de cada step

```
pending → running → [waiting-approval] → done
                  ↘ error → [retry | switch | skip]
                  ↘ skipped
```

### Duração simulada (acelerada para demonstração)

| Etapa real | Duração real | Simulação |
|-----------|-------------|-----------|
| Processamento | 8-15s | 2-4s |
| Storyboard | 12-25s | 3-6s |
| Imagens (8x) | 20-60s | 4-8s |
| Animação (8x) | 45-120s | 4-8s |
| Narração | 15-35s | 3-6s |
| Música | 30-90s | 4-8s |
| Compilação | 20-60s | 4-8s |

### Falha simulada

5% de probabilidade de falha por etapa (configurável em `workflow-simulation.js`).
Quando ocorre, exibe `ErrorBanner` com opções:
- **Tentar novamente** — re-executa mesma API
- **Trocar API** — abre modal de seleção de alternativa
- **Pular etapa** — marca como `skipped` e continua

---

## Responsividade

### Breakpoints implementados

| Breakpoint | Layout |
|-----------|--------|
| 320px | Single column, bottom nav dock |
| 640px | Audience cards em row, format buttons wrap |
| 768px | Desktop nav, stats 4 colunas, projects 2 col |
| 1024px | Sidebar fixa, workflow 2 colunas, projects 3 col |
| 1920px | Content max-width contido |

### Mobile-specific

- Bottom nav dock com ícones de 48px tap area
- Sidebar overlay com hamburger menu animado
- Fontes mínimas de 16px (evita zoom iOS)
- `padding-bottom` nos views compensando o dock
- `prefers-reduced-motion` respeitado globalmente

---

## Persistência (localStorage)

| Chave | Conteúdo |
|-------|---------|
| `vf-projects` | Array de projetos criados/salvos |
| `vf-api-selections` | APIs selecionadas por tarefa |
| `vf-audience` | Público-alvo atual |
| `vf-theme` | `dark` ou `light` |
| `vf-pref-auto` | Modo automático padrão |
| `vf-api-keys` | Chaves de API (base64, não seguro para produção) |

---

## Dark/Light Mode

Implementado via `data-theme` attribute no `<html>`:

```css
/* Dark (default) */
:root { --vf-bg: #08080f; --vf-text: #f0f0f8; }

/* Light */
[data-theme="light"] { --vf-bg: #f8f8fc; --vf-text: #0a0a18; }
```

Toggle em `VFApp.toggleTheme()` com persistência em localStorage.

---

## Próximos Passos Sugeridos

1. **Conectar ao backend real** — substituir `WorkflowSimulation` por chamadas HTTP reais ao `videoforge-ai/server.js`
2. **Substituir mock-data** — buscar APIs disponíveis do endpoint `/api/status`
3. **Upload de assets** — permitir upload de imagens de referência para o prompt
4. **Preview de vídeo** — player inline para resultado final
5. **Notificações push** — WebSocket para atualização em segundo plano

