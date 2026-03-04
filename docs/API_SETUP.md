# VideoForge AI — Guia de Obtenção de Chaves de API

> Todas as APIs listadas aqui são integradas diretamente ao VideoForge AI.
> Nenhuma chave é compartilhada ou enviada a terceiros. Cada chave é encriptada
> localmente com AES-256-GCM antes de ser armazenada em `data/config.json`.

---

## Índice

1. [Google Gemini](#1-google-gemini)
2. [Google Cloud (Imagen + TTS)](#2-google-cloud-imagen-3--text-to-speech)
3. [OpenAI (GPT-4o + DALL-E 3 + TTS)](#3-openai-gpt-4o-dall-e-3-tts)
4. [Anthropic Claude](#4-anthropic-claude-35-sonnet)
5. [ElevenLabs](#5-elevenlabs)
6. [Stability AI](#6-stability-ai)
7. [Runway ML](#7-runway-ml-gen-3-turbo)
8. [Pika Labs](#8-pika-labs)
9. [Mureka](#9-mureka)
10. [Udio](#10-udio)
11. [Replicate](#11-replicate)
12. [HuggingFace](#12-huggingface)
13. [FFmpeg (local)](#13-ffmpeg-local)
14. [Estimativa de Custos](#14-estimativa-de-custos)

---

## 1. Google Gemini

**Usado para:** Expansão de prompt (Etapa 1), Storyboard (Etapa 2)
**Custo:** Gratuito até certo limite; pago após

### Como obter:
1. Acesse **[Google AI Studio](https://aistudio.google.com/app/apikey)**
2. Faça login com sua conta Google
3. Clique em **"Create API key"**
4. Selecione um projeto Google Cloud existente ou crie um novo
5. Copie a chave gerada (formato: `AIza...`)

### Limites gratuitos (Gemini 2.0 Flash):
- 15 RPM (requests per minute)
- 1.000.000 tokens/min
- 1.500 requests/dia

### Variável de ambiente:
```env
GOOGLE_GEMINI_API_KEY=AIzaSy...
```

---

## 2. Google Cloud (Imagen 3 + Text-to-Speech)

**Usado para:** Geração de imagens (Etapa 3), Narração (Etapa 5, fallback)
**Custo:** $0.03–$0.08/imagem; TTS $16/1M caracteres

### Como obter:
1. Acesse **[Google Cloud Console](https://console.cloud.google.com)**
2. Crie ou selecione um projeto
3. Navegue para **APIs & Services → Credentials**
4. Clique em **"Create Credentials" → "API Key"**
5. Restrinja a chave para:
   - **Cloud Vision API**
   - **Cloud Text-to-Speech API**
   - **Vertex AI API** (para Imagen 3)
6. Ative as APIs no painel:
   - Pesquise "Vertex AI API" → Ativar
   - Pesquise "Cloud Text-to-Speech API" → Ativar

### Configuração adicional para Imagen 3:
```env
GOOGLE_CLOUD_API_KEY=AIzaSy...
GOOGLE_CLOUD_PROJECT_ID=seu-project-id
```

> **Nota:** Imagen 3 requer que o projeto tenha faturamento ativo no Google Cloud.

---

## 3. OpenAI (GPT-4o + DALL-E 3 + TTS)

**Usado para:** Expansão de prompt, Storyboard, Imagens (DALL-E 3), Narração
**Custo:**
- GPT-4o: $5/1M tokens input, $15/1M tokens output
- DALL-E 3 HD: $0.08/imagem 1024×1024
- TTS-1-HD: $0.030/1K caracteres

### Como obter:
1. Acesse **[platform.openai.com](https://platform.openai.com)**
2. Faça login ou crie uma conta
3. Vá para **Settings → API Keys**
4. Clique em **"Create new secret key"**
5. Dê um nome (ex: `videoforge-ai`) e copie a chave

### Variável de ambiente:
```env
OPENAI_API_KEY=sk-proj-...
```

> **Tier 1 (novo):** limite baixo. Adicione créditos em *Billing* para aumentar limits.

---

## 4. Anthropic Claude 3.5 Sonnet

**Usado para:** Expansão de prompt, Storyboard (alternativa ao Gemini)
**Custo:** $3/1M tokens input, $15/1M tokens output

### Como obter:
1. Acesse **[console.anthropic.com](https://console.anthropic.com)**
2. Crie uma conta e faça login
3. Vá para **Settings → API Keys**
4. Clique em **"Create Key"**
5. Copie a chave (formato: `sk-ant-api03-...`)

### Variável de ambiente:
```env
ANTHROPIC_API_KEY=sk-ant-api03-...
```

---

## 5. ElevenLabs

**Usado para:** Narração (Etapa 5) — primária
**Custo:**
- Free: 10.000 caracteres/mês
- Starter: $5/mês (30.000 chars)
- Creator: $22/mês (100.000 chars)

### Como obter:
1. Acesse **[elevenlabs.io](https://elevenlabs.io)**
2. Crie uma conta ou faça login
3. Vá para **Profile → Settings → API Keys**
4. Clique em **"Create API Key"**
5. Copie a chave gerada

### Vozes recomendadas para narração:
| Voz | Idioma | Estilo |
|-----|--------|--------|
| Rachel | Inglês | Narrativa quente |
| Adam | Inglês | Profissional |
| Mateus | Português | Narrador claro |
| Antoni | Inglês | Cristalino |

### Variável de ambiente:
```env
ELEVENLABS_API_KEY=sk_...
```

---

## 6. Stability AI

**Usado para:** Geração de imagens (Etapa 3) — alternativa
**Custo:** ~$0.01–0.04 por imagem (SDXL)

### Como obter:
1. Acesse **[platform.stability.ai](https://platform.stability.ai)**
2. Crie uma conta e faça login
3. Vá para **Account → API Keys**
4. Clique em **"Create API key"**
5. Copie a chave (formato: `sk-...`)

### Planos:
- Free tier: 25 créditos grátis
- Pay-as-you-go: $10 = 1.000 créditos

### Variável de ambiente:
```env
STABILITY_API_KEY=sk-...
```

---

## 7. Runway ML (Gen-3 Turbo)

**Usado para:** Animação de vídeo (Etapa 4) — primária
**Custo:** ~$0.05/segundo de vídeo gerado

### Como obter:
1. Acesse **[app.runwayml.com](https://app.runwayml.com)**
2. Crie uma conta (lista de espera pode ser necessária)
3. Vá para **Settings → API**
4. Gere uma API key

### Limites:
- Gen-3 Alpha Turbo: até 10s por clip
- Resolução: 1280×768 (16:9)

### Variável de ambiente:
```env
RUNWAYML_API_KEY=key_...
```

> **Nota:** A API de vídeo do Runway está em beta. Acesso pode requerer aprovação.

---

## 8. Pika Labs

**Usado para:** Animação de vídeo (Etapa 4) — alternativa
**Custo:** Planos a partir de $8/mês

### Como obter:
1. Acesse **[pika.art](https://pika.art)**
2. Crie uma conta
3. Vá para **Settings → API** (API está em beta invite-only)
4. Solicite acesso à API beta via formulário

### Variável de ambiente:
```env
PIKA_API_KEY=...
```

---

## 9. Mureka

**Usado para:** Música instrumental (Etapa 6) — primária
**Custo:** Planos a partir de $10/mês

### Como obter:
1. Acesse **[mureka.ai](https://mureka.ai)**
2. Crie uma conta
3. Vá para **Settings → Developer → API Keys**
4. Gere uma chave de acesso

### Variável de ambiente:
```env
MUREKA_API_KEY=...
```

---

## 10. Udio

**Usado para:** Música instrumental (Etapa 6) — alternativa
**Custo:** Planos pagos; free tier limitado

### Como obter:
1. Acesse **[udio.com](https://www.udio.com)**
2. Crie uma conta
3. Vá para **Settings → API** (acesso por solicitação)
4. Copie a API key

### Variável de ambiente:
```env
UDIO_API_KEY=...
```

---

## 11. Replicate

**Usado para:** Imagens (Flux Schnell) + Vídeo (SVD) — alternativa
**Custo:** Pay-per-prediction (~$0.003–0.05 por execução)

### Como obter:
1. Acesse **[replicate.com](https://replicate.com)**
2. Crie uma conta e faça login
3. Vá para **Account → API Tokens**
4. Clique em **"Create token"**
5. Copie o token (formato: `r8_...`)

### Modelos utilizados:
- `black-forest-labs/flux-schnell` — imagens ultra-rápidas
- `stability-ai/stable-video-diffusion` — animação

### Variável de ambiente:
```env
REPLICATE_API_TOKEN=r8_...
```

---

## 12. HuggingFace

**Usado para:** Geração de imagens open-source — fallback gratuito
**Custo:** Gratuito para Inference API com limites; pago para Inference Endpoints

### Como obter:
1. Acesse **[huggingface.co](https://huggingface.co)**
2. Crie uma conta
3. Vá para **Settings → Access Tokens**
4. Clique em **"New token"** → escolha tipo "Read"
5. Copie o token (formato: `hf_...`)

### Variável de ambiente:
```env
HUGGINGFACE_API_KEY=hf_...
```

---

## 13. FFmpeg (Local)

**Usado para:** Compilação final do vídeo (Etapa 7) — sempre primário
**Custo:** Gratuito e open-source

### Como instalar:

**macOS (Homebrew):**
```bash
brew install ffmpeg
```

**Ubuntu/Debian:**
```bash
sudo apt update && sudo apt install ffmpeg -y
```

**Windows:**
1. Acesse [ffmpeg.org/download.html](https://ffmpeg.org/download.html)
2. Baixe o build para Windows
3. Extraia e adicione ao PATH

**Verificar instalação:**
```bash
ffmpeg -version
```

---

## 14. Estimativa de Custos

### Para 1 vídeo de 60 segundos (~8 cenas):

| Etapa | API Primária | Custo Estimado |
|-------|-------------|----------------|
| 1. Prompt Expansion | Google Gemini | ~$0.001 |
| 2. Storyboard | Google Gemini | ~$0.005 |
| 3. Imagens (8 cenas) | Google Imagen 3 | ~$0.40–$0.64 |
| 4. Animação (8 clips 8s) | Runway Gen-3 | ~$3.20 |
| 5. Narração (~800 chars) | ElevenLabs | ~$0.02 |
| 6. Música (60s) | Mureka | ~$0.50 |
| 7. Compilação | FFmpeg | $0 |
| **TOTAL** | | **~$4.20–$4.40** |

### Para 1 vídeo de 60 segundos (modo econômico):

| Etapa | API Alternativa | Custo Estimado |
|-------|----------------|----------------|
| 1–2. Texto | Google Gemini | ~$0.006 |
| 3. Imagens | Stability AI SDXL | ~$0.24 |
| 4. Sem animação (static) | — | $0 |
| 5. Narração | OpenAI TTS | ~$0.02 |
| 6. Música | Udio | ~$0.20 |
| **TOTAL** | | **~$0.47** |

> Valores aproximados baseados em tabelas de preços de Julho 2025.
> Verifique as páginas de preços de cada API para valores atualizados.

---

## Dicas de Segurança

1. **Nunca** commite o arquivo `.env` no Git — ele está no `.gitignore`
2. As chaves são **encriptadas** antes de salvas em `data/config.json`
3. Use **chaves restritas** quando possível (limitar por IP ou por produto)
4. Configure **spending limits** em cada dashboard de API
5. Monitore o uso via `/api/config/usage/:apiId`

