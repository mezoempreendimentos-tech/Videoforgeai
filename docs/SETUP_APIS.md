# VideoForge AI — Guia Completo de Configuração de APIs

> **Importante:** Este backend requer self-hosting — não é compatível com TESS Infrastructure.  
> Execute localmente ou em um servidor próprio (VPS, AWS, GCP, Render, Railway, etc.)

---

## Análise: O Que o Google Pode Fazer Sozinho

O Google oferece cobertura de **5 das 7 etapas** do VideoForge sem precisar de outras APIs:

| Etapa | API Google | Custo Estimado |
|-------|-----------|----------------|
| 1 — Expansão de prompt | Gemini 2.0 Flash | ~$0.0001/chamada |
| 2 — Storyboard | Gemini 2.0 Flash | ~$0.0003/chamada |
| 3 — Geração de imagens | Imagen 3 (Vertex AI) | ~$0.020/imagem |
| 5 — Script de narração | Gemini 2.0 Flash | ~$0.0001/chamada |
| 5 — Síntese de voz | Cloud TTS Neural2 | ~$0.000016/char |
| QC — Análise de qualidade | Cloud Vision API | ~$0.0015/imagem |

**Apenas 2 etapas precisam de outras APIs:**
- **Etapa 4 (Animação):** Google não tem video generation pública via API ainda
- **Etapa 6 (Música):** Google não tem geração de música instrumental via API

---

## Parte 1: Google APIs (Stack Primária)

### 1.1 — Google Gemini (AI Studio)

**Para:** Etapas 1, 2 e geração de scripts de narração

**Passo a passo:**

1. Acesse [aistudio.google.com](https://aistudio.google.com)
2. Faça login com conta Google
3. Clique em **"Get API Key"** (botão azul, lado esquerdo)
4. Clique em **"Create API Key"**
5. Selecione um projeto Google Cloud existente ou crie novo
6. Copie a chave gerada (começa com `AIzaSy`)

**Configure no .env:**
```bash
GOOGLE_AI_API_KEY=AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

**Limites gratuitos:**
- 15 RPM (requests/minuto) gratuitos
- 1.000.000 tokens/minuto gratuitos
- Pago: $0.075/M tokens input, $0.30/M tokens output

---

### 1.2 — Google Cloud (Imagen 3 + TTS + Vision)

**Para:** Etapas 3 (imagens), 5 (narração), quality check

> Uma única conta Google Cloud dá acesso a todos os três serviços.

**Passo a passo:**

#### A) Criar Projeto Google Cloud

1. Acesse [console.cloud.google.com](https://console.cloud.google.com)
2. Clique no seletor de projetos (topo da página)
3. Clique em **"New Project"**
4. Nome: `videoforge-ai` (ou qualquer nome)
5. Anote o **Project ID** (ex: `videoforge-ai-123456`)

#### B) Habilitar as APIs necessárias

Acesse cada link abaixo e clique em **"Enable"**:

- [Vertex AI API](https://console.cloud.google.com/apis/library/aiplatform.googleapis.com) — para Imagen 3
- [Cloud Text-to-Speech API](https://console.cloud.google.com/apis/library/texttospeech.googleapis.com)
- [Cloud Vision API](https://console.cloud.google.com/apis/library/vision.googleapis.com)

#### C) Criar Service Account (chave de autenticação)

1. Acesse [IAM → Service Accounts](https://console.cloud.google.com/iam-admin/serviceaccounts)
2. Clique em **"Create Service Account"**
3. Nome: `videoforge-service`
4. Clique em **"Create and Continue"**
5. Adicione os roles (permissões):
   - `Vertex AI User` — para Imagen 3
   - `Cloud Text-to-Speech API User`
   - `Cloud Vision API User`
6. Clique em **"Done"**
7. Clique no service account criado
8. Aba **"Keys"** → **"Add Key"** → **"Create new key"** → **JSON**
9. O arquivo JSON será baixado automaticamente

#### D) Configurar no VideoForge

**Opção 1 — Via arquivo (recomendado para desenvolvimento):**
```bash
GOOGLE_APPLICATION_CREDENTIALS=/caminho/para/sua-chave.json
GOOGLE_CLOUD_PROJECT_ID=videoforge-ai-123456
GOOGLE_CLOUD_LOCATION=us-central1
```

**Opção 2 — Via variável de ambiente (recomendado para produção):**
```bash
# Cole o conteúdo JSON completo do arquivo de chave como string:
GOOGLE_CLOUD_KEY_JSON={"type":"service_account","project_id":"...","private_key":"..."}
GOOGLE_CLOUD_PROJECT_ID=videoforge-ai-123456
```

**Opção 3 — Via interface gráfica:**
1. Abra `http://localhost:3000/auth.html`
2. Vá em **"Google APIs"**
3. Insira o Project ID
4. Cole o conteúdo completo do JSON no campo "Service Account JSON"
5. Clique em **"Testar Tudo"**

**Custos Google Cloud:**

| Serviço | Preço | Créditos gratuitos |
|---------|-------|-------------------|
| Imagen 3 | $0.020/imagem | 0 (pago) |
| Cloud TTS Neural2 | $16/M caracteres | 1M chars/mês grátis |
| Cloud Vision | $1.50/1000 imagens | 1000/mês grátis |
| Vertex AI (RPM) | Configurável por quota | Trial $300 |

> 💡 **Dica:** Novos projetos Google Cloud recebem **$300 de crédito** válido por 90 dias.

---

## Parte 2: APIs Opcionais (Alternativas e Extensões)

### 2.1 — OpenAI (Fallback e Alternativas)

**Para:** Fallback para etapas 1, 2 (GPT-4o), 3 (DALL-E 3), 5 (TTS)

1. Acesse [platform.openai.com/api-keys](https://platform.openai.com/api-keys)
2. Clique em **"Create new secret key"**
3. Dê um nome e copie a chave (começa com `sk-`)

```bash
OPENAI_API_KEY=sk-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

**Custos relevantes:**
- GPT-4o: $2.50/M tokens input, $10/M tokens output
- DALL-E 3 HD: $0.080/imagem (1024×1024)
- TTS-1 HD: $0.030/1000 chars

---

### 2.2 — Anthropic Claude (Fallback para texto)

**Para:** Fallback de alta qualidade para etapas 1 e 2

1. Acesse [console.anthropic.com](https://console.anthropic.com)
2. **API Keys** → **Create Key**
3. Copie a chave (começa com `sk-ant-`)

```bash
ANTHROPIC_API_KEY=sk-ant-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

**Custo:** Claude 3.5 Sonnet — $3/M tokens input, $15/M output

---

### 2.3 — ElevenLabs (Narração Expressiva)

**Para:** Etapa 5 — narração com vozes altamente expressivas

1. Acesse [elevenlabs.io](https://elevenlabs.io)
2. Crie conta → **Settings** → **API Keys**
3. Clique em **"Create API Key"**

```bash
ELEVENLABS_API_KEY=XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

**Plano gratuito:** 10.000 caracteres/mês  
**Custo pago:** ~$0.30/1000 chars

> 💡 ElevenLabs tem vozes em português-brasileiro de alta qualidade.

---

### 2.4 — Runway Gen-3 (Animação de Vídeo)

**Para:** Etapa 4 — transformar imagens estáticas em vídeo animado

1. Acesse [app.runwayml.com](https://app.runwayml.com)
2. Crie conta e valide email
3. **Settings** → **API** → **Create API Key**

```bash
RUNWAY_API_KEY=XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

**Custo:** ~$0.05/segundo de vídeo gerado ($0.50 para vídeo de 10s)  
**Grátis:** $15 de créditos iniciais

---

### 2.5 — Mureka (Música Instrumental)

**Para:** Etapa 6 — trilhas sonoras instrumentais geradas por IA

1. Acesse [mureka.ai](https://mureka.ai)
2. Crie conta
3. **Dashboard** → **API Keys** → **Generate Key**

```bash
MUREKA_API_KEY=XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

---

### 2.6 — Stability AI (Imagens — Fallback)

**Para:** Fallback mais barato para etapa 3

1. Acesse [platform.stability.ai](https://platform.stability.ai)
2. **Account** → **API Keys** → **Create API Key**

```bash
STABILITY_API_KEY=sk-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

**Custo:** SDXL — $0.002-0.020/imagem

---

### 2.7 — Replicate (Modelos Open Source)

**Para:** Fallback para imagens (Flux) e animação (SVD)

1. Acesse [replicate.com](https://replicate.com)
2. Faça login com GitHub
3. **Account** → **API Tokens** → **Create token**

```bash
REPLICATE_API_TOKEN=r8_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

**Custo:** Pague por uso — sem assinatura

---

### 2.8 — HuggingFace (Completamente Gratuito)

**Para:** Fallback gratuito para geração de imagens

1. Acesse [huggingface.co](https://huggingface.co)
2. Crie conta → **Settings** → **Access Tokens** → **New token**

```bash
HUGGINGFACE_API_TOKEN=hf_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
```

**Custo:** Gratuito com limites (inference API compartilhada)

---

## Parte 3: Configuração do Ambiente

### Arquivo .env completo mínimo (apenas Google)

```bash
# ── Obrigatório ────────────────────────────────────────────────────────
GOOGLE_AI_API_KEY=AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXX
GOOGLE_CLOUD_PROJECT_ID=seu-projeto-123456
GOOGLE_APPLICATION_CREDENTIALS=/home/user/chave-service-account.json

# ── Sistema ────────────────────────────────────────────────────────────
ENCRYPTION_SECRET=gere-com-node-crypto-randomBytes-32-base64url
PORT=3000
NODE_ENV=development
OUTPUT_DIR=./data/output

# ── Opcional ────────────────────────────────────────────────────────────
GOOGLE_CLOUD_LOCATION=us-central1
APP_AUTH_REQUIRED=false
```

### Gerar ENCRYPTION_SECRET

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

### Verificar tudo de uma vez

```bash
cd videoforge-ai
npm install
node run-tests.js
```

---

## Parte 4: Ordem de Prioridade Recomendada

Configure nesta ordem para ter o VideoForge funcional progressivamente:

```
1. GOOGLE_AI_API_KEY          → Etapas 1, 2 funcionam (texto)
2. Google Cloud Service Account → Etapa 3 funciona (imagens)
3. Google Cloud TTS habilitado  → Etapa 5 funciona (narração)
4. ELEVENLABS_API_KEY (opcional) → Narração mais expressiva
5. RUNWAY_API_KEY (opcional)    → Etapa 4 funciona (animação)
6. MUREKA_API_KEY (opcional)    → Etapa 6 funciona (música)
7. Outras APIs                  → Fallbacks e redundância
```

> Com apenas as etapas 1 → GOOGLE_AI_API_KEY + GOOGLE_APPLICATION_CREDENTIALS,  
> o VideoForge já gera vídeos completos (sem animação e sem música).
