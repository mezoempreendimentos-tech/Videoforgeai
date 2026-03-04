# Animation & Music Test Plan

**VideoForge AI — Etapas 4 (Animação) e 6 (Música) — Plano de Testes**

---

## Pré-Requisitos

- Backend rodando: `npm start` ou `node server.js`
- FFmpeg instalado: `ffmpeg -version`
- Imagens de teste em `/tmp/test-scene-01.png` (qualquer PNG 1280×720)
- Variáveis de ambiente configuradas (pode usar chaves de teste ou mocks)

---

## CENÁRIO 1: Sucesso Mureka — Geração de Música

**Objetivo**: Confirmar que a música é gerada, baixada e salva corretamente.

**Pré-condição**: `MUREKA_API_KEY` válida configurada.

```bash
# 1. Iniciar geração
curl -X POST http://localhost:3000/api/workflow/step6 \
  -H "Content-Type: application/json" \
  -d '{
    "projectId": "test-project-001",
    "metadata": {
      "tone": "epic",
      "style": "cinematic fantasy",
      "setting": "ancient forest"
    },
    "durationSec": 60,
    "outputDir": "/tmp/videoforge-test",
    "audience": "adults",
    "styleOverride": "epic"
  }'

# Esperado:
# { "status": "running", "statusUrl": "/api/workflow/step6/test-project-001/status" }

# 2. Polling de status (repetir até concluir)
curl http://localhost:3000/api/workflow/step6/test-project-001/status

# Esperado (enquanto processando):
# { "status": "running", "provider": "mureka", "attemptLog": [...] }

# Esperado (concluído):
# { "status": "completed", "result": { "musicFile": "/tmp/videoforge-test/audio/music.mp3", "trackCount": 1 } }

# 3. Verificar arquivo
ls -lh /tmp/videoforge-test/audio/music.mp3
# Esperado: arquivo > 100KB
```

**Validações:**
- [ ] Status retorna `"running"` imediatamente após POST
- [ ] Status muda para `"completed"` após polling
- [ ] `music.mp3` existe em disco com tamanho > 100KB
- [ ] `attemptLog` contém entrada de `mureka` com `status: "success"`
- [ ] Asset registrado em `/data/music-assets.json`

---

## CENÁRIO 2: Fallback Mureka → Udio

**Objetivo**: Confirmar que, ao falhar no Mureka, o sistema tenta Udio automaticamente.

**Pré-condição**: `MUREKA_API_KEY=invalid_key_to_force_fail`, `UDIO_API_KEY` válida.

```bash
curl -X POST http://localhost:3000/api/workflow/step6 \
  -H "Content-Type: application/json" \
  -d '{
    "projectId": "test-fallback-music",
    "metadata": { "tone": "peaceful" },
    "durationSec": 30,
    "outputDir": "/tmp/videoforge-test",
    "apiKeys": {
      "mureka": "invalid_key",
      "udio": "chave_udio_valida"
    }
  }'

# Polling
curl http://localhost:3000/api/workflow/step6/test-fallback-music/status
```

**Validações:**
- [ ] `attemptLog` mostra `mureka: failed, errorCode: auth_failed`
- [ ] `attemptLog` mostra `udio: success`
- [ ] `result.provider === "udio"`
- [ ] `result.fallback === true`
- [ ] WebSocket emite `step6:fallback` com `from: "mureka"`

---

## CENÁRIO 3: Sucesso Runway — Animação de Cenas

**Objetivo**: Confirmar que cenas são animadas e salvas corretamente.

**Pré-condição**: `RUNWAY_API_KEY` válida, imagem de teste disponível.

```bash
# Prepare imagem de teste
cp /path/to/any/image.png /tmp/scene_01.png

# Iniciar animação
curl -X POST http://localhost:3000/api/workflow/step4 \
  -H "Content-Type: application/json" \
  -d '{
    "projectId": "test-animation-001",
    "images": [
      { "sceneNumber": 1, "file": "/tmp/scene_01.png" }
    ],
    "scenes": [
      {
        "sceneNumber": 1,
        "description": "Wide establishing shot of magical forest",
        "cameraMovement": "slow dolly-in",
        "action": "glowing particles float through the air",
        "atmosphere": "mystical, warm evening light"
      }
    ],
    "outputDir": "/tmp/videoforge-test",
    "format": "16:9",
    "secPerScene": 5
  }'

# Esperado: { "status": "running", "statusUrl": "..." }

# Polling a cada 10s
curl http://localhost:3000/api/workflow/step4/test-animation-001/status
```

**Validações:**
- [ ] Task submetido ao Runway com `status: RUNNING`
- [ ] Polling retorna status atualizado
- [ ] Arquivo `.mp4` salvo em `/tmp/videoforge-test/animations/scene_1.mp4`
- [ ] Arquivo tem tamanho > 500KB
- [ ] Metadata incluí width, height, fps, duration
- [ ] Asset registrado em `/data/video-assets.json`

---

## CENÁRIO 4: Fallback Runway → Pika → Estático

**Objetivo**: Testar cadeia completa de fallback na animação.

**Pré-condição**: Ambas as chaves inválidas para forçar fallback até estático.

```bash
curl -X POST http://localhost:3000/api/workflow/step4 \
  -H "Content-Type: application/json" \
  -d '{
    "projectId": "test-full-fallback",
    "images": [
      { "sceneNumber": 1, "file": "/tmp/scene_01.png" },
      { "sceneNumber": 2, "file": "/tmp/scene_01.png" }
    ],
    "scenes": [
      { "sceneNumber": 1, "description": "Test scene 1" },
      { "sceneNumber": 2, "description": "Test scene 2" }
    ],
    "outputDir": "/tmp/videoforge-test",
    "apiKeys": {
      "runway": "invalid_runway_key",
      "pika": "invalid_pika_key"
    }
  }'

# Poll até terminal
curl http://localhost:3000/api/workflow/step4/test-full-fallback/status
```

**Validações:**
- [ ] `attemptLog` mostra `runway: failed, errorCode: auth_failed`
- [ ] `attemptLog` mostra `pika: failed, errorCode: auth_failed`
- [ ] `result.provider === "static_images"`
- [ ] `result.fallback === true`
- [ ] Cada animation aponta para o arquivo de imagem original (não vídeo)
- [ ] `result.animations[0].isStatic === true`

---

## CENÁRIO 5: Cancelamento de Job em Execução

**Objetivo**: Confirmar que cancelamento interrompe o polling.

```bash
# Iniciar job
curl -X POST http://localhost:3000/api/workflow/step4 \
  -H "Content-Type: application/json" \
  -d '{
    "projectId": "test-cancel",
    "images": [{ "sceneNumber": 1, "file": "/tmp/scene_01.png" }],
    "scenes": [{ "sceneNumber": 1, "description": "Test" }],
    "outputDir": "/tmp/videoforge-test"
  }'

# Aguardar 5s e cancelar
sleep 5
curl -X POST http://localhost:3000/api/workflow/step4/test-cancel/cancel

# Verificar status
sleep 2
curl http://localhost:3000/api/workflow/step4/test-cancel/status
# Esperado: { "status": "cancelled" }
```

**Validações:**
- [ ] Status muda para `"cancelling"` imediatamente após POST /cancel
- [ ] Status muda para `"cancelled"` após confirmação
- [ ] Nenhum arquivo de vídeo parcial em disco

---

## CENÁRIO 6: Pular Etapa (Skip)

**Objetivo**: Confirmar que skip é registrado e workflow continua normalmente.

```bash
# Skip animação
curl -X POST http://localhost:3000/api/workflow/step4/test-skip/skip \
  -H "Content-Type: application/json" \
  -d '{
    "images": [
      { "sceneNumber": 1, "file": "/tmp/scene_01.png" },
      { "sceneNumber": 2, "file": "/tmp/scene_01.png" }
    ],
    "outputDir": "/tmp/videoforge-test"
  }'

# Skip música
curl -X POST http://localhost:3000/api/workflow/step6/test-skip/skip

# Verificar status de ambos
curl http://localhost:3000/api/workflow/step4/test-skip/status
curl http://localhost:3000/api/workflow/step6/test-skip/status
```

**Validações:**
- [ ] Step 4 skip: `provider: "static"`, `animations[].isStatic: true`
- [ ] Step 6 skip: `result.skipped: true`, `result.musicFile: null`
- [ ] Ambos retornam `status: "completed"`
- [ ] WebSocket emite `step4:skipped` e `step6:skipped`

---

## Matriz de Cobertura

| Cenário | Mureka | Runway | Pika | Fallback | Skip | Cancel |
|---------|--------|--------|------|----------|------|--------|
| 1 | ✅ | — | — | — | — | — |
| 2 | ❌ fallback | — | — | ✅ | — | — |
| 3 | — | ✅ | — | — | — | — |
| 4 | — | ❌ | ❌ | ✅ static | — | — |
| 5 | — | ✅ (partial) | — | — | — | ✅ |
| 6 | ✅ skip | ✅ skip | — | — | ✅ | — |

---

## Verificação de Logs

Após cada cenário, verifique os logs:

```bash
# Logs em tempo real
tail -f videoforge-ai/data/logs/app.log

# Filtrar por step
grep "Step4\|Step6\|Mureka\|Runway\|Pika" data/logs/app.log

# Assets registrados
cat data/music-assets.json | jq '.assets | length'
cat data/video-assets.json | jq '.assets | length'
```

---

## Checklist Final de Produção

Antes de ir para produção com APIs reais:

- [ ] Todos os 6 cenários passaram com APIs reais (não mocks)
- [ ] Logs não contêm stack traces inesperados
- [ ] Assets DB não contém registros órfãos (arquivo existe em disco)
- [ ] Custos estimados conferem com cobranças reais da API
- [ ] Timeout de 15min (Mureka) e 30min (Runway) são suficientes
- [ ] Retry automático funciona para erros de rede transitórios
- [ ] Socket.IO eventos chegam no frontend em <2s após mudança de status
