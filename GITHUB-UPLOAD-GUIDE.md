# 🚀 VideoForge AI — Guia de Upload para GitHub

Guia passo-a-passo com comandos prontos para publicar o VideoForge AI no GitHub.

---

## Pré-requisitos

- [ ] Git instalado: `git --version`
- [ ] Conta GitHub criada: https://github.com
- [ ] Projeto extraído e funcionando localmente (`npm start`)

---

## Parte 1 — Criar o Repositório no GitHub

1. Acesse **https://github.com/new**
2. Configure o repositório:
   - **Repository name:** `videoforge-ai`
   - **Description:** `🎬 AI-Powered Video Generation Pipeline — 7-stage orchestration with Google AI, Mureka & Runway`
   - **Visibility:** `Public` *(recomendado para comunidade)*
   - **Initialize this repository with:** ❌ Deixar DESMARCADO (já temos os arquivos)
   - **Add .gitignore:** ❌ Deixar DESMARCADO (já temos)
   - **Choose a license:** ❌ Deixar DESMARCADO (já temos MIT)
3. Clicar em **"Create repository"**
4. Copiar a URL do repositório: `https://github.com/SEU_USUARIO/videoforge-ai.git`

---

## Parte 2 — Configurar Git Localmente

```bash
# Entrar no diretório do projeto
cd videoforge-ai

# Configurar identidade do Git (se ainda não configurou)
git config --global user.name "Seu Nome"
git config --global user.email "seu@email.com"

# Verificar configuração
git config --list | grep user
```

---

## Parte 3 — Primeiro Push (repositório novo)

```bash
# Entrar no diretório do projeto
cd videoforge-ai

# Inicializar repositório Git local
git init

# Definir branch principal como main
git branch -M main

# Adicionar o remote (substituir SEU_USUARIO pelo seu usuário GitHub)
git remote add origin https://github.com/SEU_USUARIO/videoforge-ai.git

# Verificar que o .gitignore está correto (não deve listar node_modules ou .env)
cat .gitignore | grep -E "node_modules|\.env"
# Deve mostrar:
# node_modules/
# .env

# Adicionar todos os arquivos
git add .

# Verificar o que será commitado (não deve conter node_modules ou .env)
git status

# Commit inicial
git commit -m "feat: VideoForge AI v1.0.0 — Complete 7-stage AI video generation pipeline

- Google AI integration: Gemini 2.0, Imagen 3, Cloud TTS, Vision API
- Mureka API: Instrumental music generation with audience-based prompts
- Runway Gen-3 + Pika Labs: Animation with automatic fallback
- FFmpeg: Final video compilation (audio + video sync)
- Asset management: Local storage with checksum validation
- Real-time WebSocket progress updates
- API key management with AES-256-GCM encryption
- Docker support (development + production)
- Complete documentation and setup guides"

# Push para GitHub
git push -u origin main
```

---

## Parte 4 — Verificar no GitHub

Acesse: `https://github.com/SEU_USUARIO/videoforge-ai`

Você deve ver:
- [ ] Todos os arquivos na raiz
- [ ] Pasta `src/` com serviços
- [ ] Pasta `public/` com frontend
- [ ] Pasta `docs/` com documentação
- [ ] `README.md` renderizado com badges e descrição
- [ ] `LICENSE` como MIT
- [ ] `.gitignore` listado

**O que NÃO deve aparecer:**
- `node_modules/` (ignorado pelo .gitignore)
- `.env` (ignorado pelo .gitignore)
- `uploads/` (ignorado pelo .gitignore)

---

## Parte 5 — Configurações Recomendadas no GitHub

### About (Descrição do Repositório)

Clicar na engrenagem ⚙️ ao lado de "About":
- **Description:** `🎬 AI-Powered Video Generation Pipeline with Google AI, Mureka & Runway`
- **Website:** `https://SEU_USUARIO.github.io/videoforge-ai` (se usar GitHub Pages)
- **Topics:** `ai`, `video-generation`, `nodejs`, `gemini`, `runway`, `mureka`, `ffmpeg`, `pipeline`, `automation`

### Branch Protection (Recomendado para colaboração)

`Settings → Branches → Add branch protection rule`:
- Branch: `main`
- [ ] Require pull request reviews before merging
- [ ] Require status checks to pass before merging

---

## Parte 6 — Updates Futuros

Para enviar atualizações após o primeiro push:

```bash
# Ver status de modificações
git status

# Adicionar arquivos modificados
git add .

# Ou adicionar arquivo específico
git add src/services/google-service.js

# Commit com mensagem descritiva
git commit -m "fix: improve polling timeout handling in mureka-service"

# Push
git push

# Ver histórico
git log --oneline
```

---

## Parte 7 — Tags de Versão (Releases)

```bash
# Criar tag para versão atual
git tag -a v1.0.0 -m "VideoForge AI v1.0.0 — Complete 7-stage pipeline"

# Enviar a tag para GitHub
git push origin v1.0.0

# No GitHub: Releases → Draft a new release → Selecionar tag v1.0.0
# Título: VideoForge AI v1.0.0
# Descrição: (copiar do CHANGELOG.md)
# Adicionar binários: videoforge-ai-complete-v1.0.0.tar.gz + .sha256
```

---

## Parte 8 — Autenticação Segura (HTTPS vs SSH)

### Opção A: HTTPS com Token (recomendado para iniciantes)

1. Acesse: `GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens`
2. Criar token com permissão `Contents: Read and write`
3. Usar como senha quando o Git pedir:
   ```
   Username: SEU_USUARIO
   Password: ghp_SeuTokenAqui
   ```

### Opção B: SSH (recomendado para uso frequente)

```bash
# Gerar chave SSH
ssh-keygen -t ed25519 -C "seu@email.com"

# Copiar chave pública
cat ~/.ssh/id_ed25519.pub

# Adicionar no GitHub: Settings → SSH and GPG keys → New SSH key

# Trocar remote para SSH
git remote set-url origin git@github.com:SEU_USUARIO/videoforge-ai.git

# Testar
ssh -T git@github.com
```

---

## Checklist Final Antes do Push

```
Arquivos essenciais:
  [ ] server.js — Entry point do servidor
  [ ] package.json — Dependências e scripts
  [ ] .env.example — Template (NÃO o .env real)
  [ ] .gitignore — Ignora node_modules, .env, uploads
  [ ] README.md — Documentação principal
  [ ] LICENSE — MIT

Backend:
  [ ] src/services/ — Todos os serviços (google, mureka, runway, etc.)
  [ ] src/routes/ — Todas as rotas
  [ ] src/integrations/ — Todas as integrações
  [ ] src/middleware/ — Auth, logger
  [ ] src/utils/ — Crypto, polling, quota

Frontend:
  [ ] public/index.html — App principal
  [ ] public/auth.html — Configuração de APIs
  [ ] public/*.js — Scripts do cliente
  [ ] public/styles.css — Estilos

Documentação:
  [ ] docs/GETTING_STARTED.md
  [ ] docs/SETUP_APIS.md
  [ ] docs/API.md
  [ ] docs/TROUBLESHOOTING.md

Infraestrutura:
  [ ] Dockerfile
  [ ] docker-compose.yml
  [ ] .github/workflows/ci.yml

NÃO incluído (verificar):
  [ ] node_modules/ — deve estar ignorado
  [ ] .env — deve estar ignorado  
  [ ] uploads/ — deve estar ignorado
  [ ] *.log — deve estar ignorado
```

---

*VideoForge AI — Pipeline de Geração de Vídeo com IA*
