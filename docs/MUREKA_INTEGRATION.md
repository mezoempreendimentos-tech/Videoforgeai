# Mureka Integration Guide

**VideoForge AI — Etapa 6: Geração de Música Instrumental**

---

## O que é Mureka?

[Mureka](https://mureka.ai) é uma plataforma especializada em geração de música via IA. Para o VideoForge AI, ela é usada exclusivamente para trilhas **instrumentais** — sem letras, sem voz, apenas música de fundo.

**Por que Mureka?**
- Especializada em música instrumental de alta qualidade
- Suporta controle fino de estilo, tom e tempo
- Boa integração via API com polling assíncrono
- Resultados consistentes e broadcast-ready

---

## 1. Obter Chave de API

1. Acesse [platform.mureka.ai](https://platform.mureka.ai)
2. Crie uma conta (free tier disponível)
3. Vá em **Settings → API Keys**
4. Clique em **Create New API Key**
5. Copie a chave (formato: `mrk_...`)

**Planos:**
| Plano | Créditos | Preço | Suficiente para |
|-------|----------|-------|-----------------|
| Free | 10/mês | Grátis | ~5-10 músicas curtas |
| Starter | 100/mês | $9.99 | ~50-100 músicas |
| Pro | 500/mês | $39.99 | ~250-500 músicas |

> 1 crédito ≈ 1 minuto de música gerada.

---

## 2. Configurar no VideoForge

### Via interface (recomendado)

1. Abra o VideoForge AI
2. Clique em **Configurações de API** (ícone engrenagem)
3. Na aba **Música**, insira sua chave Mureka
4. Clique em **Testar Conexão**
5. ✅ Confirme o status verde

### Via arquivo .env

```bash
# .env
MUREKA_API_KEY=mrk_sua_chave_aqui
MUREKA_BASE_URL=https://api.mureka.ai
MUREKA_MODEL=mureka-v3
MUREKA_POLL_INTERVAL_MS=3000
MUREKA_POLL_TIMEOUT_MS=900000
```

---

## 3. Como Funciona o Fluxo

```
MurekaService.generateMusic()
        │
        ▼
POST /v1/song/generate
   { prompt, lyrics_type: "instrumental", model: "mureka-v3" }
        │
        ▼
Recebe { id: "task_123..." }
        │
        ▼
PollingEngine.poll(taskId)
   GET /v1/song/query/{task_id}   ← a cada 3s (backoff até 20s)
        │
        ├── status: "pending"  → aguarda
        ├── status: "running"  → aguarda
        └── status: "completed" → extrai flac_url / mp3_url
        │
        ▼
Download audio → /workspace/video_output/audio/music.mp3
        │
        ▼
Para vídeos > 120s: repete N vezes → FFmpeg concat
```

---

## 4. Prompts por Público-Alvo

### Crianças (4–12 anos)
```
playful whimsical orchestral, happy melody, light woodwinds, bright strings,
mood: joyful, cheerful, adventurous,
moderate tempo, 100-120 bpm,
no dark tones, no dissonance, no complex harmonies,
purely instrumental, no lyrics, no vocals,
seamlessly loopable, high quality, broadcast ready
```

### Adolescentes (13–18 anos)
```
energetic modern cinematic, dynamic synth elements, punchy drums, electronic undertones,
mood: exciting, powerful, driven,
energetic tempo, 120-140 bpm,
no old-fashioned sounds,
purely instrumental, no lyrics, no vocals,
high quality, broadcast ready
```

### Adultos (18+ anos)
```
sophisticated cinematic orchestral, rich harmonics, dramatic strings, brass accents,
mood: dramatic, immersive, emotional depth,
varied tempo matching narrative arc,
no childish melodies,
purely instrumental, no lyrics, no vocals,
high quality, broadcast ready, 320kbps
```

---

## 5. Estilos de Música por Tom da Narrativa

| Tom | Estilo Mureka Recomendado |
|-----|--------------------------|
| `epic` | orchestral epic cinematic, powerful brass, dramatic strings |
| `melancholic` | ambient melancholic, slow piano, soft strings, contemplative |
| `inspiring` | uplifting orchestral, building momentum, hopeful melody |
| `tense` | dark ambient thriller, pulsing tension, low drones |
| `peaceful` | ambient peaceful, soft pads, gentle piano, relaxing |
| `adventurous` | adventurous cinematic, bold percussion, world music |
| `romantic` | romantic orchestral, violin melody, soft piano |
| `mysterious` | mysterious ambient, ethereal pads, subtle percussion |
| `energetic` | energetic electronic cinematic, driving rhythm |
| `documentary` | documentary background, neutral orchestral, subtle |

---

## 6. Vídeos Longos (>120s)

Para vídeos que excedem 120 segundos, o VideoForge gera **múltiplas faixas** e as concatena com FFmpeg:

```
Vídeo de 300s → 3 faixas de 100s cada
Vídeo de 500s → 5 faixas de 100s cada

Faixa 1: "opening movement, gentle build, establishing theme"
Faixa 2: "development section 2 of 3, sustained energy"
Faixa 3: "climax and resolution, powerful peak then gradual release"
```

O FFmpeg aplica **fade-out de 3 segundos** no final automaticamente.

---

## 7. Estimativa de Custo

| Duração do Vídeo | Créditos Mureka | Custo Estimado |
|-----------------|-----------------|----------------|
| 30s | ~0.5 | ~$0.05 |
| 60s | ~1 | ~$0.10 |
| 120s | ~2 | ~$0.20 |
| 300s | ~5 | ~$0.50 |
| 500s | ~8.5 | ~$0.85 |
| 700s | ~12 | ~$1.20 |

---

## 8. Exemplos cURL

### Testar autenticação
```bash
curl -X GET https://api.mureka.ai/v1/me \
  -H "Authorization: Bearer mrk_sua_chave"
```

### Submeter geração de música
```bash
curl -X POST https://api.mureka.ai/v1/song/generate \
  -H "Authorization: Bearer mrk_sua_chave" \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "epic cinematic orchestral, powerful brass, dramatic strings, mood: heroic, purely instrumental, no vocals, high quality",
    "lyrics_type": "instrumental",
    "model": "mureka-v3"
  }'

# Resposta:
# { "id": "task_abc123...", "status": "pending" }
```

### Verificar status (polling)
```bash
curl -X GET https://api.mureka.ai/v1/song/query/task_abc123 \
  -H "Authorization: Bearer mrk_sua_chave"

# Enquanto processando:
# { "id": "task_abc123", "status": "running" }

# Quando concluído:
# { "id": "task_abc123", "status": "completed", "flac_url": "https://...", "mp3_url": "https://..." }
```

### Download da música
```bash
curl -L "https://cdn.mureka.ai/music/task_abc123.mp3" \
  -o music.mp3
```

---

## 9. Troubleshooting

### Erro: `401 Unauthorized`
- Verifique se a chave começa com `mrk_`
- Confirme que a chave não expirou no dashboard Mureka
- Teste via cURL antes de inserir no VideoForge

### Erro: `402 Payment Required`
- Créditos esgotados no plano atual
- Faça upgrade do plano ou aguarde renovação mensal
- O VideoForge oferece a opção "Pular etapa" para continuar sem música

### Polling timeout após 15 minutos
- Servidor Mureka pode estar com alta carga
- Use a opção **[Tentar novamente com mesmo ID]** — o job ainda pode estar processando
- Alternativamente, **[Trocar para Udio]** como fallback

### Música com qualidade baixa
- Aumente a especificidade do prompt de estilo
- Use o modelo `mureka-v3` (padrão) em vez de `mureka-v1`
- Evite prompts muito genéricos (ex: apenas "cinematic") — adicione detalhes

### Audio muito curto para o vídeo
- Verifique `durationSec` no payload de geração
- Para vídeos > 120s, o sistema gera múltiplas faixas automaticamente
- Confirme que o FFmpeg está instalado e acessível no PATH

---

## 10. Fallback: Udio

Se Mureka falhar, o VideoForge tenta automaticamente o **Udio**:

```
Mureka → (falha) → Udio → (falha) → Pular música
```

Configure a chave Udio em `.env`:
```bash
UDIO_API_KEY=sua_chave_udio
```

> **Nota**: A API do Udio não tem documentação pública oficial. O suporte pode ser instável.
