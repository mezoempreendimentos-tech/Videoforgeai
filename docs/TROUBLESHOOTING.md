# VideoForge AI — Resolução de Problemas

---

## Índice

1. [Problemas de conexão](#1-problemas-de-conexão)
2. [Erros de API](#2-erros-de-api)
3. [Problemas de geração de imagem](#3-problemas-de-geração-de-imagem)
4. [Problemas de áudio](#4-problemas-de-áudio)
5. [Problemas de compilação de vídeo](#5-problemas-de-compilação-de-vídeo)
6. [Problemas de interface](#6-problemas-de-interface)
7. [Problemas de configuração](#7-problemas-de-configuração)
8. [Erros de criptografia](#8-erros-de-criptografia)
9. [Performance e limites](#9-performance-e-limites)
10. [Diagnóstico avançado](#10-diagnóstico-avançado)

---

## 1. Problemas de Conexão

### ❌ Indicador mostra "Desconectado" ou "Conectando…"

**Causa:** O servidor não está rodando ou está na porta errada.

**Solução:**
```bash
# 1. Verifique se o servidor está rodando
curl http://localhost:3000/health

# 2. Se não estiver, inicie-o
npm start

# 3. Verifique se a porta 3000 está em uso por outro processo
lsof -i :3000       # macOS/Linux
netstat -ano | findstr :3000  # Windows

# 4. Mude a porta se necessário
PORT=3001 npm start
```

Em seguida, atualize a URL do backend na aba **Configurações** da interface.

---

### ❌ "CORS error" ou "Network request failed"

**Causa:** Política de CORS bloqueando a requisição.

**Solução:**
```bash
# Certifique-se de acessar via http://localhost:3000
# NÃO acesse via file:///index.html

# Se usar porta customizada, atualize CORS_ORIGIN no .env:
CORS_ORIGIN=http://localhost:3001
```

---

### ❌ WebSocket desconecta frequentemente

**Causa:** Timeout de rede ou firewall corporativo.

**Solução:** O sistema usa polling automático como fallback. Adicione ao `.env`:
```dotenv
# Força polling (mais estável em redes corporativas)
SOCKET_TRANSPORT=polling
```

---

## 2. Erros de API

### ❌ "API key invalid" ou "Unauthorized" (401)

**Causa:** Chave de API incorreta ou expirada.

**Solução:**
1. Acesse `http://localhost:3000/api-config.html`
2. Localize a API com erro
3. Clique em **"Editar"** e cole a chave correta
4. Clique em **"Testar Conexão"** para verificar

Cada API tem sua página de chaves — consulte o [API_SETUP.md](./API_SETUP.md).

---

### ❌ "Rate limit exceeded" (429)

**Causa:** Excedeu o limite de requisições do plano.

**Solução:**
```bash
# O sistema faz retry automático com backoff exponencial (até 3x)
# Se persistir, configure um intervalo maior no .env:
API_RETRY_DELAY_MS=5000
API_MAX_RETRIES=5
```

Ou use o botão **"Trocar API"** para usar uma alternativa.

---

### ❌ "Insufficient credits" ou "Payment required" (402)

**Causa:** Créditos insuficientes na API.

**Solução:**
- Acesse o painel da API (ver URLs em [API_SETUP.md](./API_SETUP.md)) e recarregue
- Ou use a opção **"Trocar API"** para uma alternativa gratuita (ex: HuggingFace para imagens)

---

### ❌ Timeout em chamadas de API (> 60 segundos)

**Causa:** APIs de vídeo/animação podem demorar mais (Runway Gen-3 pode levar 3-5 min).

**Solução:**
```dotenv
# Aumente o timeout para APIs lentas
API_TIMEOUT_MS=300000   # 5 minutos
```

O sistema aguarda automaticamente o polling de APIs assíncronas (Runway, Mureka, Pika).

---

### ❌ Gemini: "SAFETY" ou "HARM_CATEGORY"

**Causa:** O prompt foi bloqueado pelos filtros de segurança do Gemini.

**Solução:**
- Reformule o prompt evitando linguagem que possa ser interpretada como violenta ou adulta
- Use o botão **"Trocar API"** e selecione Claude 3.5 Sonnet (filtros mais permissivos para ficção)
- Adicione ao prompt: *"Conteúdo apropriado para todas as idades, tom narrativo educativo"*

---

### ❌ ElevenLabs: "voice_not_found"

**Causa:** ID de voz inválido ou voz deletada da conta.

**Solução:**
```bash
# Liste suas vozes disponíveis
curl https://api.elevenlabs.io/v1/voices \
  -H "xi-api-key: SUA_CHAVE"
```

Use um dos IDs retornados no `api-config.html` ou deixe o padrão (`Rachel`).

---

## 3. Problemas de Geração de Imagem

### ❌ DALL-E 3: "content_policy_violation"

**Causa:** Prompt viola a política de conteúdo da OpenAI.

**Solução:**
- Evite referências a pessoas reais, conteúdo violento ou sensual
- Adicione ao prompt de imagem: *"digital art, safe for all audiences, children's book illustration style"*
- Use **"Trocar API"** para Stable Diffusion XL (menos restritivo)

---

### ❌ Imagens geradas com qualidade baixa

**Causa:** Prompt de imagem muito vago ou genérico.

**Solução:** O agente de imagens gera prompts detalhados automaticamente. Se o resultado for ruim:
1. Clique em **"Revisar"** no modal de aprovação
2. Descreva o que está errado (ex: *"personagens com rostos distorcidos"*)
3. O sistema refinará o prompt e tentará novamente

---

### ❌ Imagens inconsistentes entre cenas

**Causa:** Modelos de difusão não têm memória de imagens anteriores.

**Solução:** Esta é uma limitação conhecida. Para maior consistência:
- Use a opção **"Trocar API"** para **Replicate / Flux** que tem melhor consistência de estilo
- O storyboard inclui instruções de paleta e estilo para minimizar variações
- Para projetos profissionais, considere usar o modo manual e aprovar cada cena individualmente

---

### ❌ Stable Diffusion retorna 503

**Causa:** Serviço da Stability AI sobrecarregado.

**Solução:**
```bash
# Verifique o status do serviço
curl https://api.stability.ai/v1/user/balance \
  -H "Authorization: Bearer SUA_CHAVE"
```

Se o serviço estiver fora, use **"Trocar API"** para DALL-E 3 ou HuggingFace.

---

## 4. Problemas de Áudio

### ❌ Narração com pronúncia incorreta em português

**Causa:** Voz configurada para outro idioma.

**Solução:**
1. Em `api-config.html`, na seção ElevenLabs, selecione uma voz pt-BR
2. Vozes recomendadas para pt-BR: `Mateus`, `Sofia` (IDs variám por conta)
3. Ou use **Google Cloud TTS** com voz `pt-BR-Neural2-B` ou `pt-BR-Wavenet-A`

---

### ❌ Arquivos de narração não sincronizados com cenas

**Causa:** Duração do TTS difere da duração calculada das cenas.

**Solução:** O sistema ajusta automaticamente a velocidade de exibição das imagens para corresponder à duração do áudio. Se ainda estiver dessincronizado:
```bash
# Verifique o arquivo gerado
ffprobe data/projects/<id>/audio/narration.mp3

# Recompile manualmente com timestamps corretos
# (use o endpoint da API)
curl -X POST http://localhost:3000/api/workflow/step/7 \
  -H "Content-Type: application/json" \
  -d '{"projectId": "<id>", "recompile": true}'
```

---

### ❌ Mureka não gera a música

**Causa:** API de música em fase beta com disponibilidade limitada.

**Solução:**
1. Clique em **"Trocar API"** na Etapa 6
2. Selecione **Udio** ou **Stability Audio**
3. Se nenhuma estiver disponível, use **"Pular Etapa"** — o vídeo será compilado sem música

---

### ❌ Arquivo de áudio corrompido

**Causa:** Download parcial ou timeout durante geração.

**Solução:**
```bash
# Verifique o arquivo
file data/projects/<id>/audio/narration.mp3

# Se corrompido, delete e refaça apenas a etapa de áudio
rm data/projects/<id>/audio/narration.mp3
# Refaça via interface: "Refazer" na Etapa 5
```

---

## 5. Problemas de Compilação de Vídeo

### ❌ "ffmpeg: command not found"

**Causa:** FFmpeg não está instalado ou não está no PATH.

**Solução:**
```bash
# macOS
brew install ffmpeg

# Ubuntu
sudo apt install ffmpeg -y

# Verificar instalação
ffmpeg -version

# Se instalado mas não encontrado, adicione ao PATH
export PATH=$PATH:/usr/local/bin
```

---

### ❌ Vídeo final sem áudio

**Causa:** Arquivos de áudio não encontrados no diretório esperado.

**Solução:**
```bash
# Verifique se os arquivos existem
ls -la data/projects/<id>/audio/

# Paths esperados:
# data/projects/<id>/audio/narration.mp3
# data/projects/<id>/audio/music.mp3
```

Se os arquivos existirem mas o vídeo não tiver áudio, recompile:
```bash
curl -X POST http://localhost:3000/api/workflow/step/7/retry \
  -H "Content-Type: application/json" \
  -d '{"projectId": "<id>"}'
```

---

### ❌ Vídeo final com qualidade baixa

**Causa:** Configuração padrão do FFmpeg usa CRF 23.

**Solução:** Aumente a qualidade no `data/config.json`:
```json
{
  "ffmpeg": {
    "videoCodec": "libx264",
    "crf": 18,
    "preset": "slow",
    "audioCodec": "aac",
    "audioBitrate": "192k"
  }
}
```

---

### ❌ Erro "out of disk space" durante compilação

**Causa:** Vídeos longos com muitas cenas consomem muito espaço.

**Solução:**
```bash
# Verifique espaço disponível
df -h

# Limpe projetos antigos
rm -rf data/projects/projeto-antigo-id/

# Mova outputs para disco externo e use symlinks
```

Para vídeos de 700 segundos, reserve pelo menos **10 GB** de espaço livre.

---

## 6. Problemas de Interface

### ❌ Seletor de API não exibe as opções corretas

**Causa:** Cache de status das APIs desatualizado.

**Solução:**
- Acesse a aba **"APIs"** e aguarde o ping automático
- Ou recarregue a página (F5)
- O type guard é ativo por design: APIs de texto nunca aparecem na Etapa 3 (imagens)

---

### ❌ Modal de aprovação não aparece no modo manual

**Causa:** Evento WebSocket não foi recebido pelo cliente.

**Solução:**
- Verifique o indicador de conexão (deve estar verde)
- Abra o console do navegador (F12) e procure por erros
- Recarregue a página — o estado do workflow é restaurado do localStorage

---

### ❌ Log em tempo real parou de atualizar

**Causa:** Conexão WebSocket perdida.

**Solução:**
- O sistema reconecta automaticamente em até 5 tentativas
- Se o indicador mostrar **"Desconectado"**, reinicie o servidor
- O log histórico está disponível em `data/logs/combined.log`

---

### ❌ Interface em branco após carregar

**Causa:** Erro de JavaScript impedindo a inicialização.

**Solução:**
1. Abra o console (F12 → Console)
2. Procure por erros em vermelho
3. Problemas comuns:
   - `socket.io-client` não carregado (sem internet para CDN) → use modo offline:
     ```html
     <!-- Substitua no index.html: -->
     <script src="/socket.io/socket.io.js"></script>
     ```
   - Erro de importação de módulo → verifique se todos os arquivos `.js` existem em `public/`

---

## 7. Problemas de Configuração

### ❌ Chaves de API não persistem após reiniciar

**Causa:** `data/config.json` não está sendo criado.

**Solução:**
```bash
# Verifique permissões
ls -la data/
chmod 755 data/

# Crie o arquivo manualmente se necessário
echo '{}' > data/config.json
```

---

### ❌ "ENCRYPTION_KEY must be 32 bytes"

**Causa:** Chave de criptografia incorreta no `.env`.

**Solução:**
```bash
# Gere uma chave válida (32 bytes em hex = 64 caracteres)
openssl rand -hex 32

# Cole no .env:
ENCRYPTION_KEY=resultado-do-comando-acima
```

**IMPORTANTE:** Se você mudar a `ENCRYPTION_KEY` após já ter salvo chaves de API, precisará recadastrar todas as chaves (as antigas foram criptografadas com a chave antiga).

---

### ❌ Projeto não aparece na listagem

**Causa:** Arquivo de projeto corrompido ou permissão incorreta.

**Solução:**
```bash
# Liste projetos no sistema de arquivos
ls -la data/projects/

# Valide o JSON de um projeto
cat data/projects/<id>/project.json | python3 -m json.tool
```

---

## 8. Erros de Criptografia

### ❌ "Decryption failed" ao usar chave de API

**Causa:** Dado corrompido ou chave de criptografia trocada.

**Solução:**
1. Acesse `api-config.html`
2. Delete a chave corrompida
3. Re-insira a chave de API
4. Clique em "Salvar"

A chave é re-criptografada com a `ENCRYPTION_KEY` atual.

---

## 9. Performance e Limites

### ⚠ Vídeos longos (>300s) demoram muito

**Estimativas reais:**

| Duração | Cenas | Imagens | Animação | Narração | Música | Total |
|---------|-------|---------|----------|----------|--------|-------|
| 60s     | 8     | ~4 min  | —        | ~1 min   | ~2 min | ~7 min |
| 300s    | 38    | ~19 min | 38×30s=19min | ~3 min | ~5 min | ~46 min |
| 700s    | 88    | ~44 min | 88×30s=44min | ~7 min | ~10 min | ~1h45 |

**Otimizações para vídeos longos:**
- Use **modo automático** para evitar pauses manuais
- Use **Stable Diffusion XL** (mais rápido que DALL-E 3) para imagens
- Use **Google Cloud TTS** (mais rápido que ElevenLabs) para narração

---

### ⚠ Muitas requisições simultâneas

**Causa:** Geração de muitas cenas em paralelo pode exceder rate limits.

**Solução:** Configure o delay entre requisições:
```dotenv
# Intervalo entre chamadas de imagem (ms)
IMAGE_GENERATION_DELAY=2000

# Máximo de cenas em paralelo
MAX_PARALLEL_REQUESTS=3
```

---

## 10. Diagnóstico Avançado

### Verificar saúde do sistema

```bash
# Health check completo
curl http://localhost:3000/health | python3 -m json.tool

# Status de todas as APIs
curl http://localhost:3000/api/status | python3 -m json.tool

# Logs detalhados
tail -f data/logs/combined.log

# Apenas erros
tail -f data/logs/error.log
```

---

### Ativar modo verbose

```dotenv
# No .env
LOG_LEVEL=debug
```

Reinicie o servidor. Você verá cada chamada de API, token count, latência e resposta completa nos logs.

---

### Testar uma API individualmente

```bash
# Teste Gemini
curl http://localhost:3000/api/test/gemini-2.0

# Teste ElevenLabs
curl http://localhost:3000/api/test/elevenlabs

# Teste DALL-E 3
curl http://localhost:3000/api/test/dall-e-3
```

---

### Resetar completamente

```bash
# Limpa todos os dados (chaves de API incluídas!)
rm -f data/config.json
rm -rf data/projects/
rm -rf data/logs/

# Recria estrutura
npm run setup
```

---

## Suporte

Se o problema persistir após tentar as soluções acima:

1. Verifique os logs em `data/logs/error.log`
2. Copie o erro completo (com stack trace)
3. Abra uma issue com: versão do Node.js, SO, API utilizada, e mensagem de erro completa

---

*Última atualização: VideoForge AI v3.0.0*
