# 📦 VideoForge AI — Instruções de Extração

**Arquivo:** `videoforge-ai-complete-v1.0.0.tar.gz`  
**Versão:** 1.0.0  
**Pipeline:** 7 etapas com Google AI, Mureka, Runway/Pika e FFmpeg

---

## Validar Integridade (Recomendado)

Antes de extrair, valide o checksum SHA-256 para garantir que o download não foi corrompido:

```bash
# Linux / macOS
sha256sum -c videoforge-ai-complete-v1.0.0.tar.gz.sha256

# macOS alternativo
shasum -a 256 -c videoforge-ai-complete-v1.0.0.tar.gz.sha256

# Windows (PowerShell)
$hash = (Get-FileHash videoforge-ai-complete-v1.0.0.tar.gz -Algorithm SHA256).Hash
$expected = (Get-Content videoforge-ai-complete-v1.0.0.tar.gz.sha256).Split(" ")[0].ToUpper()
if ($hash -eq $expected) { "✅ OK" } else { "❌ FALHOU" }
```

**Resultado esperado:** `videoforge-ai-complete-v1.0.0.tar.gz: OK`

---

## Extração por Sistema Operacional

### 🐧 Linux

```bash
# Opção 1: Extração simples
tar -xzf videoforge-ai-complete-v1.0.0.tar.gz

# Opção 2: Extração com progresso visual
tar -xzvf videoforge-ai-complete-v1.0.0.tar.gz

# Opção 3: Extrair em diretório específico
mkdir -p ~/projetos
tar -xzf videoforge-ai-complete-v1.0.0.tar.gz -C ~/projetos

# Navegar para o projeto
cd videoforge-ai
```

### 🍎 macOS

```bash
# Via Terminal (mesmos comandos do Linux)
tar -xzf videoforge-ai-complete-v1.0.0.tar.gz

# Ou via Finder:
# Duplo-clique no arquivo .tar.gz → extrai automaticamente

# Navegar para o projeto
cd videoforge-ai
```

### 🪟 Windows

```powershell
# PowerShell (Windows 10/11 — tar nativo)
tar -xzf videoforge-ai-complete-v1.0.0.tar.gz

# Ou via Git Bash (recomendado)
tar -xzf videoforge-ai-complete-v1.0.0.tar.gz

# Ou 7-Zip (GUI):
# Clique direito → 7-Zip → Extrair aqui

# Navegar
cd videoforge-ai
```

---

## Configuração Rápida Pós-Extração

### Opção A — Script Automático (recomendado)

```bash
# O script detecta seu OS e instala tudo automaticamente
bash install-from-archive.sh
```

O script faz:
1. ✅ Verifica Node.js (v18+) e npm
2. ✅ Instala dependências (`npm install`)
3. ✅ Cria `.env` a partir do `.env.example`
4. ✅ Cria diretórios necessários (`uploads/`, `data/logs/`, etc.)
5. ✅ Verifica se FFmpeg está instalado
6. ✅ Exibe instruções de próximos passos

### Opção B — Setup Manual

```bash
# 1. Entrar no diretório
cd videoforge-ai

# 2. Instalar Node.js (se não tiver)
# https://nodejs.org/ — versão LTS 18+

# 3. Instalar dependências
npm install

# 4. Configurar ambiente
cp .env.example .env
# Editar .env com suas chaves de API (nano, vim ou VS Code)
nano .env

# 5. Criar diretórios
mkdir -p uploads/{images,audio,video,temp}
mkdir -p data/{logs,projects}

# 6. Instalar FFmpeg (necessário para compilação)
# Ubuntu/Debian:  sudo apt-get install -y ffmpeg
# macOS:          brew install ffmpeg
# Windows:        winget install ffmpeg

# 7. Iniciar servidor
npm start

# 8. Abrir no navegador
# http://localhost:3000
```

### Opção C — Docker (sem instalar Node.js localmente)

```bash
cd videoforge-ai

# Verificar que Docker está instalado
docker --version

# Iniciar ambiente de desenvolvimento completo
docker-compose -f docker-compose.dev.yml up -d

# Verificar que está rodando
docker-compose -f docker-compose.dev.yml ps

# Abrir no navegador
# http://localhost:3000
```

---

## Após Iniciar — Primeiros Passos

```
1. Abrir http://localhost:3000 no navegador
2. Clicar em "Configurar APIs" no menu
3. Inserir sua chave do Google Cloud (cobre 5 das 7 etapas)
4. Testar conexão (botão "Testar")
5. Clicar em "Novo Projeto"
6. Inserir prompt, selecionar público-alvo e configurações
7. Clicar em "Executar Pipeline"
```

---

## Verificar Instalação

```bash
# Testar se o servidor responde
curl http://localhost:3000/api/health

# Testar APIs configuradas
node run-tests.js

# Ver logs em tempo real
npm run logs
```

---

## Próximos Passos — GitHub

Após extrair e testar localmente, publique no GitHub:

```bash
cd videoforge-ai

# Inicializar repositório
git init
git branch -M main

# Adicionar remote (substituir SEU_USUARIO)
git remote add origin https://github.com/SEU_USUARIO/videoforge-ai.git

# Commit inicial
git add .
git commit -m "feat: VideoForge AI v1.0.0 — Complete 7-stage AI video pipeline"

# Push
git push -u origin main
```

---

## Suporte

- **Documentação:** `docs/TROUBLESHOOTING.md`
- **Setup APIs:** `docs/SETUP_APIS.md`
- **Issues:** https://github.com/SEU_USUARIO/videoforge-ai/issues
- **Discord:** [link do seu servidor]

---

*VideoForge AI — Pipeline de Geração de Vídeo com IA*
