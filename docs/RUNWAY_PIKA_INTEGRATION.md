# Runway Gen-3 + Pika Labs Integration Guide

**VideoForge AI — Etapa 4: Animação de Cenas**

---

## Visão Geral

A Etapa 4 transforma imagens estáticas em vídeos curtos animados (5–10s por cena). O sistema usa:

| Prioridade | Provider | Qualidade | Custo/clip |
|-----------|----------|-----------|-----------|
| 1 (primária) | **Runway Gen-3 Turbo** | Excelente | ~$0.05–$0.10 |
| 2 (fallback) | **Pika Labs** | Muito boa | ~$0.04–$0.08 |
| 3 (fallback final) | **Imagens Estáticas** | N/A | Grátis |

---

## Parte 1: Runway Gen-3 Turbo

### 1.1 Obter Chave de API

1. Acesse [app.runwayml.com](https://app.runwayml.com)
2. Crie conta ou faça login
3. Vá em **Settings → API**
4. Clique em **Generate New Key**
5. Copie a chave

**Planos:**
| Plano | Runs/mês | Preço |
|-------|----------|-------|
| Free | 25 | Grátis |
| Standard | 625 | $15/mês |
| Pro | 2.250 | $35/mês |
| Unlimited | Ilimitado | $95/mês |

> Para 60 vídeos/mês com 8 cenas = **480 runs** → Plano Pro recomendado.

### 1.2 Configurar

```bash
# .env
RUNWAY_API_KEY=rk_prod_sua_chave_aqui
RUNWAY_BASE_URL=https://api.dev.runwayml.com/v1
RUNWAY_API_VERSION=2024-11-06
RUNWAY_POLL_INTERVAL_MS=5000
RUNWAY_POLL_TIMEOUT_MS=1800000
RUNWAY_CONCURRENCY=2
```

### 1.3 Como Funciona

```
RunwayService.animateScenes()
        │
        ▼  (para cada cena em paralelo, max 2 simultâneas)
POST /v1/image_to_video
   {
     model: "gen3a_turbo",
     promptImage: "data:image/png;base64,...",
     promptText: "slow cinematic dolly-in...",
     duration: 5,
     ratio: "1280:768",
     watermark: false,
     seed: 12345
   }
        │
        ▼
Recebe { id: "task_abc..." }
        │
        ▼
PollingEngine.poll(taskId)
   GET /v1/tasks/{task_id}   ← a cada 5s (backoff até 30s)
        │
        ├── status: "RUNNING"   → aguarda
        └── status: "SUCCEEDED" → extrai output[0] (video URL)
        │
        ▼
Download .mp4 → /workspace/video_output/animations/scene_N.mp4
```

### 1.4 Formatos Suportados

| Formato | Ratio Runway | Resolução |
|---------|-------------|-----------|
| 16:9 (paisagem) | `1280:768` | HD |
| 9:16 (retrato/stories) | `768:1280` | HD |
| 1:1 (quadrado) | `960:960` | HD |
| 4:3 (clássico) | `1024:768` | HD |

### 1.5 Templates de Motion Prompt

O VideoForge gera automaticamente prompts de movimento baseados no tipo de cena:

```javascript
// Cena de estabelecimento
"slow cinematic dolly-in, gentle zoom into scene, smooth camera glide, cinematic quality"

// Cena de ação
"dynamic camera tracking shot, following subject, slight shake for energy"

// Cena de diálogo
"gentle push-in on subject, shallow depth of field, subtle rack focus"

// Paisagem ampla
"wide panoramic sweep, slow horizontal pan, drone-like movement"

// Close-up
"static with subtle breathing motion, slight parallax effect"

// Vista aérea
"orbital camera movement around subject, bird's eye perspective"
```

### 1.6 cURL — Runway

**Submeter tarefa de animação:**
```bash
# 1. Converter imagem para base64
IMAGE_B64=$(base64 -i scene_01.png)

# 2. Submeter
curl -X POST https://api.dev.runwayml.com/v1/image_to_video \
  -H "Authorization: Bearer rk_prod_sua_chave" \
  -H "X-Runway-Version: 2024-11-06" \
  -H "Content-Type: application/json" \
  -d "{
    \"model\": \"gen3a_turbo\",
    \"promptImage\": \"data:image/png;base64,${IMAGE_B64}\",
    \"promptText\": \"slow cinematic dolly-in, smooth camera glide, cinematic quality\",
    \"duration\": 5,
    \"ratio\": \"1280:768\",
    \"watermark\": false
  }"
# Resposta: { "id": "7e6f3c..." }
```

**Verificar status:**
```bash
curl -X GET https://api.dev.runwayml.com/v1/tasks/7e6f3c... \
  -H "Authorization: Bearer rk_prod_sua_chave" \
  -H "X-Runway-Version: 2024-11-06"

# RUNNING: { "id": "...", "status": "RUNNING", "progress": 0.6 }
# SUCCEEDED: { "id": "...", "status": "SUCCEEDED", "output": ["https://...video.mp4"] }
```

**Cancelar tarefa:**
```bash
curl -X DELETE https://api.dev.runwayml.com/v1/tasks/7e6f3c... \
  -H "Authorization: Bearer rk_prod_sua_chave" \
  -H "X-Runway-Version: 2024-11-06"
```

---

## Parte 2: Pika Labs (Fallback)

### 2.1 Obter Acesso

1. Acesse [pika.art](https://pika.art)
2. Crie conta
3. Vá em **Settings → API** (disponível em planos pagos)
4. Gere uma API Key

> **Nota**: A API do Pika Labs é atualmente beta com acesso por convite. Verifique disponibilidade em [pika.art/api](https://pika.art/api).

### 2.2 Configurar

```bash
# .env
PIKA_API_KEY=pk_sua_chave_aqui
PIKA_BASE_URL=https://api.pika.art
PIKA_POLL_INTERVAL_MS=6000
PIKA_POLL_TIMEOUT_MS=1200000
ANIMATION_FALLBACK_ENABLED=true
```

### 2.3 cURL — Pika

```bash
# Submeter geração
IMAGE_B64=$(base64 -i scene_01.png)

curl -X POST https://api.pika.art/v1/generate \
  -H "Authorization: Bearer pk_sua_chave" \
  -H "Content-Type: application/json" \
  -d "{
    \"promptText\": \"smooth cinematic camera movement, cinematic quality\",
    \"image\": \"data:image/png;base64,${IMAGE_B64}\",
    \"options\": {
      \"frameRate\": 24,
      \"aspectRatio\": \"16:9\",
      \"duration\": 5,
      \"motion\": 1,
      \"guidanceScale\": 16
    }
  }"

# Verificar status
curl -X GET https://api.pika.art/v1/tasks/task_id_aqui \
  -H "Authorization: Bearer pk_sua_chave"
```

---

## Parte 3: Sistema de Fallback

### 3.1 Lógica de Fallback

```
AnimationOrchestrator.animate()
          │
          ▼
    [1] Runway Gen-3
          │
     sucesso? ──── SIM ──→ usar resultado
          │
         NÃO
          │ (classifica erro: timeout / quota / auth / job_failed)
          ▼
    [2] Pika Labs
          │
     sucesso? ──── SIM ──→ usar resultado
          │
         NÃO
          │
          ▼
    [3] Imagens Estáticas
          │ (FFmpeg slideshow — sem animação)
          ▼
       resultado final
```

### 3.2 Classificação de Erros

| Código | Significado | Ação automática |
|--------|-------------|-----------------|
| `auth_failed` | Chave inválida | Não tenta próximo provider (fix key) |
| `quota_exceeded` | Créditos esgotados | Tenta próximo provider |
| `timeout` | Job >30min | Tenta próximo provider |
| `job_failed` | Erro interno da API | Tenta próximo provider |
| `rate_limited` | Muitas requisições | Espera 30s e tenta novamente |
| `service_unavailable` | API fora do ar | Tenta próximo provider |

### 3.3 Configurar Fallback

```bash
# .env
ANIMATION_FALLBACK_ENABLED=true    # habilita fallback automático
ANIMATION_FALLBACK_ON_QUOTA=true   # fallback se quota esgotada
ANIMATION_MAX_RETRIES=1            # tentativas por provider
```

### 3.4 Override Manual (UI)

O usuário pode forçar um provider específico no payload:

```json
POST /api/workflow/step4
{
  "projectId": "proj_abc",
  "forceProvider": "pika",    // força Pika sem tentar Runway
  ...
}
```

---

## Parte 4: Comparativo de Qualidade

| Característica | Runway Gen-3 | Pika Labs |
|----------------|-------------|-----------|
| Qualidade de movimento | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ |
| Consistência temporal | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ |
| Velocidade de geração | ~60-120s | ~90-150s |
| Duração máxima | 10s | 8s |
| Estabilidade da API | ⭐⭐⭐⭐ | ⭐⭐⭐ |
| Custo por clip | $0.05–$0.10 | $0.04–$0.08 |
| Disponibilidade | Pública | Beta/Invite |

**Recomendação**: Use Runway como primária, Pika como fallback. Se nenhuma for acessível, o modo estático produz resultados decentes para narrativas com imagens de alta qualidade.

---

## Parte 5: Estimativa de Custo por Projeto

| Duração do Vídeo | Cenas | Runway (5s/cena) | Pika (5s/cena) |
|-----------------|-------|-----------------|----------------|
| 30s | 4 | ~$0.30 | ~$0.20 |
| 60s | 8 | ~$0.60 | ~$0.40 |
| 120s | 15 | ~$1.13 | ~$0.75 |
| 300s | 38 | ~$2.85 | ~$1.90 |
| 500s | 63 | ~$4.73 | ~$3.15 |
| 700s | 88 | ~$6.60 | ~$4.40 |

> Cálculo baseado em ~$0.075/clip (Runway) e ~$0.05/clip (Pika).

---

## Parte 6: Troubleshooting

### Runway: `FAILED` com `failureCode: "ERR_OUT_OF_CREDITS"`
```
→ Solução: Upgrade do plano em app.runwayml.com/billing
→ VideoForge: [Trocar para Pika] ou [Usar imagens estáticas]
```

### Runway: Vídeo gerado com artefatos visuais
```
→ Solução: Reduza a complexidade do motion prompt
→ Use prompts mais simples: "smooth camera movement"
→ Evite: "complex sequence", "multiple subjects", "fast cuts"
```

### Pika: `403 Forbidden`
```
→ Sua conta pode não ter acesso à API ainda
→ Solicite acesso em pika.art/api
→ VideoForge: Use imagens estáticas como fallback
```

### Timeout após 30 minutos
```
→ Ambas as APIs estão sobrecarregadas
→ Tente em horário de menor demanda (early morning UTC)
→ Considere usar imagens estáticas para este projeto
```

### Imagens muito grandes causando timeout no upload
```
→ O VideoForge limita imagens a 4MB por cena
→ Verifique a etapa 3 (geração de imagens) para tamanho dos arquivos
→ Use format="jpeg" para reduzir tamanho se necessário
```
