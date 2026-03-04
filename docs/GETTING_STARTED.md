# VideoForge AI — Guia de Início Rápido

> **Tempo estimado:** 15 minutos para instalação completa e primeiro vídeo.

---

## Pré-requisitos

| Requisito | Versão Mínima | Como verificar |
|---|---|---|
| Node.js | 18.0+ | `node --version` |
| npm | 9.0+ | `npm --version` |
| FFmpeg | 6.0+ | `ffmpeg -version` |
| Git | qualquer | `git --version` |

### Instalar FFmpeg (se necessário)

```bash
# macOS
brew install ffmpeg

# Ubuntu / Debian
sudo apt update && sudo apt install ffmpeg -y

# Windows (via Chocolatey)
choco install ffmpeg
```

---

## Passo 1 — Clonar e instalar dependências

```bash
# Clone o repositório (ou extraia o ZIP)
git clone <url-do-repositorio> videoforge-ai
cd videoforge-ai

# Instale as dependências do Node.js
npm install
```

**Pacotes instalados automaticamente:**
- `express` + `socket.io` — servidor e WebSocket
- `@google/generative-ai` — Gemini
- `@anthropic-ai/sdk` — Claude
- `openai` — GPT-4o, DALL-E 3, TTS
- `elevenlabs` — narração
- `axios` — chamadas HTTP (Stability, Runway, Mureka, etc.)
- `fluent-ffmpeg` — compilação de vídeo
- `node-cron` — monitor de APIs
- `winston` — logging
- `crypto` (nativo) — criptografia AES-256

---

## Passo 2 — Configurar variáveis de ambiente

```bash
# Copie o template
cp .env.example .env
```

Abra `.env` no seu editor e preencha **pelo menos uma API** de cada categoria para começar:

```dotenv
# ── OBRIGATÓRIO para Etapa 1 e 2 (Texto/LLM) ──────────────────
GEMINI_API_KEY=AIza...          # google.com/ai/studio (gratuito)
# ou
OPENAI_API_KEY=sk-proj-...     # platform.openai.com
# ou
ANTHROPIC_API_KEY=sk-ant-...   # console.anthropic.com

# ── OBRIGATÓRIO para Etapa 3 (Imagens) ────────────────────────
OPENAI_API_KEY=sk-proj-...     # DALL-E 3 (se não configurou acima)
# ou
STABILITY_API_KEY=sk-...       # platform.stability.ai

# ── OPCIONAL: Narração (Etapa 5) ──────────────────────────────
ELEVENLABS_API_KEY=...          # elevenlabs.io (tier gratuito disponível)

# ── OPCIONAL: Música (Etapa 6) ────────────────────────────────
MUREKA_API_KEY=...              # mureka.ai

# ── OPCIONAL: Animação (Etapa 4) ──────────────────────────────
RUNWAY_API_KEY=...              # dev.runwayml.com

# ── SEGURANÇA (gere uma chave aleatória) ───────────────────────
ENCRYPTION_KEY=gere-com-openssl-rand-hex-32

# ── SERVIDOR ──────────────────────────────────────────────────
PORT=3000
NODE_ENV=development
```

> **Mínimo para funcionar:** `GEMINI_API_KEY` (ou `OPENAI_API_KEY`) + `OPENAI_API_KEY` (para DALL-E 3).
> 
> O sistema usa **fallback automático**: se uma API falha, tenta a próxima disponível.

---

## Passo 3 — Iniciar o servidor

```bash
# Modo de desenvolvimento (com hot-reload)
npm run dev

# ─── OU ───

# Modo produção
npm start
```

Você verá no terminal:

```
✓ VideoForge AI Backend iniciado
  → Servidor: http://localhost:3000
  → WebSocket: ws://localhost:3000
  → API Config: http://localhost:3000/api-config
  → Logs: data/logs/
```

---

## Passo 4 — Abrir a interface

Abra o navegador em: **[http://localhost:3000](http://localhost:3000)**

```
┌─────────────────────────────────────────────────────────────┐
│  VideoForgeAI    ● Conectado         [▷ Gerar Vídeo]       │
├──────────┬──────────────────────────────────────────────────┤
│ ✦ Novo   │  Novo Projeto                                    │
│ ◈ Pipeline│  Configure e inicie a geração de vídeo com IA  │
│ ◉ Projetos│                                                  │
│ ⬡ APIs   │  [Prompt do Projeto    ]  [Resumo do Projeto  ] │
│ ⟳ Hist.  │  [Parâmetros do Vídeo  ]  [Custo: ~$0.35      ] │
│ ⚙ Config │  [APIs por Etapa       ]  [▷ Iniciar Geração  ] │
└──────────┴──────────────────────────────────────────────────┘
```

O indicador no topo esquerdo deve mostrar **● Conectado** em verde.

---

## Passo 5 — Configurar suas chaves de API (interface gráfica)

Acesse **[http://localhost:3000/api-config.html](http://localhost:3000/api-config.html)** para:

1. Inserir chaves de API com interface segura (chaves são criptografadas com AES-256)
2. Testar conexão de cada API com o botão **"Testar Conexão"**
3. Definir qual API é padrão para cada tarefa
4. Monitorar status (online/offline/degraded) de todas as APIs

---

## Passo 6 — Criar seu primeiro vídeo

### Exemplo rápido (30 segundos, modo automático):

1. **Nome do Projeto:** `Primeiro Vídeo Teste`
2. **Prompt:**
   ```
   Um conto visual sobre uma criança que descobre um livro mágico em
   uma biblioteca antiga. As páginas ganham vida com criaturas encantadas
   que a guiam por uma aventura de imaginação e sabedoria.
   ```
3. **Formato:** `16:9`
4. **Duração:** `30 segundos`
5. **Animação:** `Estática` (mais rápido para teste)
6. **Áudio:** `Narração` (apenas)
7. **Modo:** `100% Automático` ✓ (liga o toggle)
8. Clique em **▷ Iniciar Geração**

### O que acontece nos próximos minutos:

```
Etapa 1 — Gemini expande seu prompt em detalhes narrativos completos
     ↓
Etapa 2 — Claude gera storyboard com 4 cenas detalhadas
     ↓
Etapa 3 — DALL-E 3 gera uma imagem para cada cena (~60s)
     ↓
Etapa 4 — Pulada (animação estática)
     ↓
Etapa 5 — ElevenLabs narra o roteiro em pt-BR (~30s)
     ↓
Etapa 6 — Pulada (sem música neste exemplo)
     ↓
Etapa 7 — FFmpeg compila imagens + narração em vídeo final
     ↓
✓ Arquivos prontos em: data/projects/<id>/output/
```

### Arquivos de saída:

```
data/projects/<project-id>/output/
├── video_final.mp4       ← vídeo completo
├── narration.mp3         ← áudio de narração isolado
└── music.mp3             ← áudio de música isolado (se gerado)
```

---

## Passo 7 — Modo manual (revisão por etapa)

Com o toggle em **Manual**, após cada etapa você verá o modal:

```
┌─────────────────────────────────────────────────────────────┐
│  Etapa 2 — Geração do Storyboard                           │
│  ─────────────────────────────────────────────────────────  │
│  [Preview do storyboard gerado...]                         │
│                                                             │
│  ┌─────────────────┐ ┌─────────────────┐                  │
│  │ ✓ Aprovado      │ │ ✎ Revisar       │                  │
│  │   Próxima Etapa │ │   Resultado     │                  │
│  └─────────────────┘ └─────────────────┘                  │
│  ┌─────────────────┐ ┌─────────────────┐                  │
│  │ ↺ Refazer com   │ │ → Pular Esta    │                  │
│  │   Outra API     │ │   Etapa         │                  │
│  └─────────────────┘ └─────────────────┘                  │
└─────────────────────────────────────────────────────────────┘
```

**"Refazer com Outra API"** abre o seletor de API onde você pode:
- Ver todas as APIs compatíveis (type guard ativo)
- Comparar custo, velocidade e qualidade
- Selecionar e tentar novamente automaticamente

---

## Estrutura de Pastas

```
videoforge-ai/
├── server.js                  ← Ponto de entrada do servidor
├── package.json               ← Dependências
├── .env                       ← Suas chaves de API (não commite!)
├── .env.example               ← Template de chaves
├── public/                    ← Frontend (servido pelo Express)
│   ├── index.html             ← Interface principal
│   ├── api-config.html        ← Configuração de APIs
│   ├── styles.css             ← Estilos
│   ├── workflow-client.js     ← Orquestrador WebSocket cliente
│   ├── api-selector.js        ← Seletor inteligente de APIs
│   ├── ui-components.js       ← Componentes reutilizáveis
│   └── app.js                 ← Controlador principal da UI
├── src/
│   ├── api-manager.js         ← Gerenciador central de APIs
│   ├── api-mapping.js         ← Mapeamento tarefa → API
│   ├── encryption.js          ← AES-256-GCM para chaves
│   ├── error-handler.js       ← Classificação e fallback
│   ├── database.js            ← Persistência JSON
│   ├── api-status-monitor.js  ← Monitor de saúde das APIs
│   ├── routes/                ← Rotas Express
│   │   ├── workflow.js        ← 7 etapas do pipeline
│   │   ├── api-config.js      ← CRUD de configurações
│   │   ├── api-status.js      ← Status das APIs
│   │   └── projects.js        ← CRUD de projetos
│   ├── integrations/          ← 15 integrações de APIs
│   └── utils/logger.js        ← Logging estruturado
├── data/
│   ├── config.json            ← Chaves encriptadas (gerado em runtime)
│   ├── projects/              ← Um JSON por projeto
│   └── logs/                  ← Arquivos de log rotativos
└── docs/
    ├── GETTING_STARTED.md     ← Este arquivo
    ├── API_SETUP.md           ← Guia de obtenção de chaves
    ├── ARCHITECTURE.md        ← Arquitetura técnica
    └── TROUBLESHOOTING.md     ← Resolução de problemas
```

---

## Comandos Úteis

```bash
# Iniciar servidor
npm start

# Modo desenvolvimento (nodemon)
npm run dev

# Verificar saúde do servidor
curl http://localhost:3000/health

# Verificar status de todas as APIs
curl http://localhost:3000/api/status

# Ver logs em tempo real
tail -f data/logs/combined.log

# Listar projetos
curl http://localhost:3000/api/projects

# Ver projeto específico
curl http://localhost:3000/api/projects/<project-id>
```

---

## Próximos Passos

- Leia o [Guia de APIs](./API_SETUP.md) para obter chaves das 15+ APIs suportadas
- Consulte os [Exemplos de Projetos](../examples/) para casos de uso avançados
- Veja o [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) se encontrar problemas
- Ajuste configurações avançadas em `data/config.json`
