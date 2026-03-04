# VideoForge AI — Plano de Testes com APIs Reais

## Pré-requisitos

```bash
cd videoforge-ai
cp .env.example .env
# Preencha as chaves no .env
npm install
node run-tests.js  # Verificação inicial
npm start          # Inicia o servidor
```

---

## Teste 1 — Verificação de Ambiente

```bash
node run-tests.js
```

**Resultado esperado:**
```
✓ Node.js v18+
✓ FFmpeg encontrado
✓ package.json presente
✓ node_modules instalados
✓ .env arquivo
✓ Criptografia AES-256-GCM: funcionando
```

---

## Teste 2 — Teste Individual de APIs

```bash
# Testa apenas Google
node api-test-suite.js google

# Testa apenas ElevenLabs
node api-test-suite.js elevenlabs

# Testa todas
node api-test-suite.js
```

**Resultado esperado para Gemini:**
```
✓ 245ms — Resposta: "OK" | Modelo: gemini-2.0-flash-exp
```

---

## Teste 3 — Etapa 1: Expansão de Prompt via cURL

```bash
curl -X POST http://localhost:3000/api/workflow/step1 \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Uma criança descobre uma floresta mágica onde os animais falam",
    "audience": "children",
    "duration": 60,
    "format": "16:9",
    "animationType": "static",
    "audioOptions": ["narration", "music"]
  }'
```

**Resultado esperado:**
```json
{
  "ok": true,
  "stepId": "step1_prompt_expansion",
  "result": {
    "theme": "...",
    "tone": "...",
    "visualStyle": "...",
    "estimatedScenes": 8,
    "preview": "..."
  }
}
```

**Tempo esperado:** 5-15 segundos

---

## Teste 4 — Etapa 2: Storyboard via cURL

```bash
curl -X POST http://localhost:3000/api/workflow/step2 \
  -H "Content-Type: application/json" \
  -d '{
    "briefPath": "./data/output/test-job/brief.json",
    "duration": 60,
    "format": "16:9",
    "animationType": "static"
  }'
```

**Resultado esperado:**
```json
{
  "ok": true,
  "sceneCount": 8,
  "storyboardPath": "./data/output/test-job/storyboard.json"
}
```

---

## Teste 5 — Workflow Completo (modo automático)

**Via interface:**
1. Abra `http://localhost:3000`
2. Clique em **"Novo Projeto"**
3. Preencha:
   - Prompt: "Uma aventura na floresta"
   - Público: Crianças
   - Duração: 30s
   - Formato: 16:9
   - Animação: Estática
   - Áudio: Narração
4. Clique em **"Gerar 100% Automático"**
5. Monitore o log em tempo real
6. Aguarde conclusão (~3-8 minutos para 30s sem animação)

**Arquivos gerados esperados:**
```
data/output/{jobId}/
├── brief.json
├── storyboard.json
├── images/
│   ├── scene_001.png
│   ├── scene_002.png
│   └── ... (4 cenas para 30s)
├── audio/
│   ├── narration.mp3
│   └── narration_script.json
└── video_final.mp4
```

---

## Teste 6 — Status das APIs

```bash
curl http://localhost:3000/api/status
```

**Resultado esperado:**
```json
{
  "gemini":  { "status": "connected", "latency": 234 },
  "imagen":  { "status": "connected" },
  "tts":     { "status": "connected", "voicesAvailable": 12 },
  "vision":  { "status": "connected" },
  "runway":  { "status": "error", "error": "API Key não configurada" },
  "mureka":  { "status": "error", "error": "API Key não configurada" }
}
```

---

## Teste 7 — Fallback de API

**Simular falha do Gemini e verificar fallback para GPT-4:**

1. Defina temporariamente `GOOGLE_AI_API_KEY=invalid` no .env
2. Configure `OPENAI_API_KEY=sk-...` com chave válida
3. Inicie o servidor e execute o Teste 3 novamente
4. Observe no log: `Fallback ativado: google-gemini → openai-gpt`

---

## Teste 8 — Configuração via Interface

1. Abra `http://localhost:3000/auth.html`
2. Vá em **"Google APIs"**
3. Insira sua chave Gemini
4. Clique em **"Testar"**
5. **Resultado esperado:** Badge verde "✓ Conectado" + latência em ms
6. Clique em **"Salvar"**
7. Abra DevTools → Application → localStorage
8. Verifique que `vf_api_keys_v2` contém dados cifrados (não texto plano)

---

## Teste 9 — Fila de Jobs

```bash
# Inicia 3 jobs simultâneos
for i in 1 2 3; do
  curl -X POST http://localhost:3000/api/workflow/start \
    -H "Content-Type: application/json" \
    -d "{\"params\": {\"prompt\": \"Teste $i\", \"duration\": 30}}" &
done

# Verifica status da fila
curl http://localhost:3000/api/queue/stats
```

**Resultado esperado:**
```json
{
  "waiting": 1,
  "active": 2,
  "completed": 0,
  "failed": 0,
  "mode": "in-memory"
}
```

---

## Checklist de Validação

| Teste | Critério de Sucesso |
|-------|---------------------|
| Deps  | Node 18+, FFmpeg, npm install OK |
| Env   | GOOGLE_AI_API_KEY configurada |
| Gemini | Responde em <30s, retorna JSON |
| Imagen | Gera PNG por cena |
| TTS   | Arquivo .mp3 gerado |
| FFmpeg | video_final.mp4 gerado |
| Auth  | Chaves cifradas no localStorage |
| Fallback | Troca automática de API ao falhar |
| Queue | Limite de concorrência respeitado |

---

## Troubleshooting Rápido

**"GOOGLE_AI_API_KEY não configurada"**
→ Adicione no `.env` e reinicie o servidor

**"Permission denied" no Imagen**
→ Verifique se a role "Vertex AI User" foi adicionada ao Service Account

**"FFmpeg not found"**
→ `brew install ffmpeg` (Mac) ou `apt install ffmpeg` (Ubuntu)

**Imagens não geradas após 30s**
→ Verifique quota: `node api-test-suite.js imagen`

**WebSocket não conecta**
→ Verifique se o servidor está rodando na porta correta: `npm start`
