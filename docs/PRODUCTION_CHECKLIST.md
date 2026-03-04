# VideoForge AI — Checklist de Produção

> ⚠️ **Aviso de Hosting:** O backend Node.js do VideoForge requer self-hosting.  
> Ele não é compatível com plataformas frontend-only (Vercel, Netlify, TESS, etc.).  
> Use: VPS própria, Railway, Render, AWS EC2, GCP Cloud Run, ou Docker.

---

## ☐ Ambiente

- [ ] Node.js 18+ instalado no servidor
- [ ] FFmpeg instalado e acessível via PATH
- [ ] `npm install` executado sem erros
- [ ] Arquivo `.env` criado a partir de `.env.example`
- [ ] `ENCRYPTION_SECRET` gerado e configurado (64+ chars aleatórios)
- [ ] `NODE_ENV=production` definido
- [ ] `APP_AUTH_REQUIRED=true` para acesso protegido
- [ ] `APP_MASTER_KEY` gerado e configurado

## ☐ APIs Google (Mínimo Obrigatório)

- [ ] `GOOGLE_AI_API_KEY` configurada e testada (`node api-test-suite.js gemini`)
- [ ] Google Cloud Project criado
- [ ] APIs habilitadas: Vertex AI, Cloud TTS, Cloud Vision
- [ ] Service Account criado com roles corretas
- [ ] `GOOGLE_CLOUD_KEY_JSON` ou `GOOGLE_APPLICATION_CREDENTIALS` configurado
- [ ] `GOOGLE_CLOUD_PROJECT_ID` e `GOOGLE_CLOUD_LOCATION` definidos
- [ ] Billing account vinculado ao projeto Google Cloud

## ☐ APIs Opcionais (Recomendadas)

- [ ] `ELEVENLABS_API_KEY` configurada (narração de alta qualidade)
- [ ] `RUNWAY_API_KEY` configurada (animação de vídeo)
- [ ] `MUREKA_API_KEY` configurada (música instrumental)
- [ ] `OPENAI_API_KEY` configurada (fallback texto + imagens)

## ☐ Segurança

- [ ] HTTPS configurado (certificado TLS via Let's Encrypt ou reverse proxy)
- [ ] `cors` configurado com origens corretas (não `*` em produção)
- [ ] Rate limiting habilitado (`RATE_LIMIT_MAX=50`)
- [ ] Arquivo `.env` no `.gitignore` — NUNCA commitado
- [ ] Service Account JSON no `.gitignore`
- [ ] Logs sensíveis não expõem chaves de API

## ☐ Performance

- [ ] Redis configurado para fila de jobs (`REDIS_URL`)
- [ ] `QUEUE_CONCURRENCY` ajustado para capacidade do servidor (sugestão: 2-3)
- [ ] `IMAGE_GENERATION_CONCURRENCY` configurado (sugestão: 3)
- [ ] Timeout de aprovação configurado (`APPROVAL_TIMEOUT_MS=300000`)
- [ ] Diretório de output com espaço suficiente (50GB+ recomendado)
- [ ] Limpeza automática de jobs antigos configurada

## ☐ Armazenamento

- [ ] `OUTPUT_DIR` aponta para volume com espaço adequado
- [ ] Backup automatizado da pasta `data/`
- [ ] Permissões de escrita corretas no `OUTPUT_DIR`

## ☐ Validação Final

```bash
# Execute todos os testes antes de liberar produção
node run-tests.js
```

- [ ] Todos os testes de dependência passam
- [ ] APIs obrigatórias respondendo (status "ok")
- [ ] Criptografia funcionando
- [ ] FFmpeg gerando vídeo de teste
- [ ] Interface carregando sem erros JS no console
- [ ] WebSocket conectando corretamente

## ☐ Deploy

```bash
# Opção 1: PM2 (recomendado para VPS)
npm install -g pm2
pm2 start server.js --name videoforge-ai
pm2 save
pm2 startup

# Opção 2: Docker
docker build -t videoforge-ai .
docker run -d --env-file .env -p 3000:3000 videoforge-ai

# Opção 3: Railway / Render
# Conecte o repositório e configure as env vars pelo painel
```

## ☐ Monitoramento

- [ ] Logs disponíveis em `data/logs/`
- [ ] Alertas de quota configurados (80% do limite)
- [ ] Health check endpoint: `GET /health` respondendo `200 OK`
- [ ] Monitoramento de uptime configurado (UptimeRobot, BetterStack, etc.)

---

## Custos Estimados de Infraestrutura

| Componente | Custo Mensal Estimado |
|-----------|----------------------|
| VPS básica (2 vCPU, 4GB RAM) | $10-20/mês |
| Google Cloud APIs (50 vídeos/mês) | $15-50/mês |
| ElevenLabs (Starter) | $5/mês |
| Runway (Standart) | $15/mês |
| Redis (Railway/Render) | $0-10/mês |
| **Total estimado** | **$45-95/mês** |

> Para uso pessoal (5-10 vídeos/mês), apenas as APIs Google (com crédito inicial de $300) + FFmpeg local já são suficientes.
