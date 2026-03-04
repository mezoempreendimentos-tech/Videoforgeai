#!/usr/bin/env bash
# =============================================================================
# VideoForge AI — install-from-archive.sh
# Script de instalação automática após extração do arquivo .tar.gz
# Uso: bash install-from-archive.sh
# =============================================================================

set -euo pipefail

# ─── Cores ──────────────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
BOLD='\033[1m'
RESET='\033[0m'

# ─── Helpers ─────────────────────────────────────────────────────────────────
ok()   { echo -e "${GREEN}  ✅ $*${RESET}"; }
warn() { echo -e "${YELLOW}  ⚠️  $*${RESET}"; }
err()  { echo -e "${RED}  ❌ $*${RESET}"; }
info() { echo -e "${CYAN}  ℹ️  $*${RESET}"; }
step() { echo -e "\n${BOLD}${BLUE}▶ $*${RESET}"; }
line() { echo -e "${BLUE}────────────────────────────────────────────────${RESET}"; }

# ─── Banner ──────────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}${CYAN}"
cat << 'EOF'
  ╦  ╦╦╔╦╗╔═╗╔═╗╔═╗╦═╗╔═╗╔═╗  ╔═╗╦
  ╚╗╔╝║ ║║║╣ ║ ║╠╣ ╠╦╝║ ╦║╣   ╠═╣║
   ╚╝ ╩═╩╝╚═╝╚═╝╚  ╩╚═╚═╝╚═╝  ╩ ╩╩
  AI Video Generation Pipeline — v1.0.0
  Install from Archive Script
EOF
echo -e "${RESET}"
line

# ─── Detectar OS ─────────────────────────────────────────────────────────────
detect_os() {
  if [[ "$OSTYPE" == "linux-gnu"* ]]; then
    echo "linux"
  elif [[ "$OSTYPE" == "darwin"* ]]; then
    echo "macos"
  elif [[ "$OSTYPE" == "msys" || "$OSTYPE" == "cygwin" || "$OSTYPE" == "win32" ]]; then
    echo "windows"
  else
    echo "unknown"
  fi
}

OS=$(detect_os)
info "Sistema operacional detectado: ${BOLD}$OS${RESET}"

# ─── Detectar diretório do projeto ───────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR=""

# Verificar se o script está dentro do projeto ou ao lado
if [[ -f "$SCRIPT_DIR/server.js" ]]; then
  PROJECT_DIR="$SCRIPT_DIR"
elif [[ -d "$SCRIPT_DIR/videoforge-ai" ]]; then
  PROJECT_DIR="$SCRIPT_DIR/videoforge-ai"
else
  err "Não foi possível encontrar o diretório do projeto VideoForge AI."
  echo "  Certifique-se de que este script está na raiz do projeto ou ao lado da pasta videoforge-ai/"
  exit 1
fi

info "Diretório do projeto: ${BOLD}$PROJECT_DIR${RESET}"
cd "$PROJECT_DIR"

# ─── Step 1: Verificar Node.js ────────────────────────────────────────────────
step "Verificando Node.js"

if ! command -v node &> /dev/null; then
  err "Node.js não está instalado."
  echo ""
  case $OS in
    linux)
      warn "Instale com:"
      echo "  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -"
      echo "  sudo apt-get install -y nodejs"
      ;;
    macos)
      warn "Instale com:"
      echo "  brew install node@20"
      echo "  Ou: https://nodejs.org/en/download"
      ;;
    windows)
      warn "Instale com:"
      echo "  winget install OpenJS.NodeJS.LTS"
      echo "  Ou: https://nodejs.org/en/download"
      ;;
  esac
  exit 1
fi

NODE_VERSION=$(node --version | sed 's/v//')
NODE_MAJOR=$(echo "$NODE_VERSION" | cut -d. -f1)

if [[ "$NODE_MAJOR" -lt 18 ]]; then
  err "Node.js v${NODE_VERSION} é muito antigo. Versão mínima: v18.0.0"
  warn "Atualize em: https://nodejs.org/"
  exit 1
fi

ok "Node.js v${NODE_VERSION} ✓"

# ─── Step 2: Verificar npm ───────────────────────────────────────────────────
step "Verificando npm"

if ! command -v npm &> /dev/null; then
  err "npm não encontrado. Reinstale Node.js."
  exit 1
fi

NPM_VERSION=$(npm --version)
ok "npm v${NPM_VERSION} ✓"

# ─── Step 3: Instalar dependências ───────────────────────────────────────────
step "Instalando dependências do projeto"

if [[ -f "package.json" ]]; then
  echo "  Executando: npm install..."
  npm install --silent 2>&1 | tail -5 || {
    warn "npm install com advertências. Tentando com --legacy-peer-deps..."
    npm install --legacy-peer-deps --silent 2>&1 | tail -5
  }
  ok "Dependências instaladas com sucesso"
else
  err "package.json não encontrado em: $PROJECT_DIR"
  exit 1
fi

# ─── Step 4: Verificar FFmpeg ────────────────────────────────────────────────
step "Verificando FFmpeg (necessário para compilação de vídeo)"

if command -v ffmpeg &> /dev/null; then
  FFMPEG_VERSION=$(ffmpeg -version 2>&1 | head -1 | awk '{print $3}')
  ok "FFmpeg $FFMPEG_VERSION ✓"
else
  warn "FFmpeg não encontrado. A Etapa 7 (compilação) não funcionará sem ele."
  echo ""
  case $OS in
    linux)
      echo "  Instalar FFmpeg:"
      echo "  ${CYAN}sudo apt-get install -y ffmpeg${RESET}   # Ubuntu/Debian"
      echo "  ${CYAN}sudo dnf install -y ffmpeg${RESET}       # Fedora/RHEL"
      echo "  ${CYAN}sudo pacman -S ffmpeg${RESET}            # Arch Linux"
      ;;
    macos)
      echo "  Instalar FFmpeg:"
      echo "  ${CYAN}brew install ffmpeg${RESET}"
      ;;
    windows)
      echo "  Instalar FFmpeg:"
      echo "  ${CYAN}winget install FFmpeg${RESET}"
      echo "  Ou: https://ffmpeg.org/download.html"
      ;;
  esac
  echo ""
  read -r -p "  Continuar mesmo sem FFmpeg? [s/N] " CONFIRM
  if [[ ! "$CONFIRM" =~ ^[sS]$ ]]; then
    info "Instale FFmpeg e execute novamente."
    exit 0
  fi
fi

# ─── Step 5: Configurar .env ─────────────────────────────────────────────────
step "Configurando arquivo de ambiente (.env)"

if [[ -f ".env" ]]; then
  warn ".env já existe. Mantendo configuração atual."
  ok ".env existente preservado"
else
  if [[ -f ".env.example" ]]; then
    cp .env.example .env
    ok ".env criado a partir de .env.example"
    warn "IMPORTANTE: Edite .env com suas chaves de API antes de iniciar!"
    echo "  ${CYAN}nano .env${RESET}   # Linux/macOS"
    echo "  ${CYAN}notepad .env${RESET} # Windows"
  else
    err ".env.example não encontrado. Verifique a extração do arquivo."
    exit 1
  fi
fi

# ─── Step 6: Criar diretórios necessários ────────────────────────────────────
step "Criando estrutura de diretórios"

DIRS=(
  "uploads"
  "uploads/images"
  "uploads/audio"
  "uploads/video"
  "uploads/temp"
  "data"
  "data/logs"
  "data/projects"
  "data/cache"
)

for dir in "${DIRS[@]}"; do
  mkdir -p "$dir"
  echo "  📁 $dir"
done

ok "Diretórios criados"

# ─── Step 7: Verificar permissões ────────────────────────────────────────────
step "Verificando permissões"

if touch "uploads/.write_test" 2>/dev/null; then
  rm "uploads/.write_test"
  ok "Permissões de escrita em uploads/ ✓"
else
  err "Sem permissão de escrita em uploads/"
  [[ "$OS" == "linux" || "$OS" == "macos" ]] && echo "  Execute: chmod 755 uploads/"
  exit 1
fi

# ─── Step 8: Tornar scripts executáveis ──────────────────────────────────────
step "Configurando permissões de scripts"

SCRIPTS=("setup.sh" "run-tests.js")
for script in "${SCRIPTS[@]}"; do
  if [[ -f "$script" ]]; then
    chmod +x "$script" 2>/dev/null || true
    ok "chmod +x $script"
  fi
done

# ─── Step 9: Verificar Docker (opcional) ─────────────────────────────────────
step "Verificando Docker (opcional)"

if command -v docker &> /dev/null && command -v docker-compose &> /dev/null; then
  DOCKER_VERSION=$(docker --version | awk '{print $3}' | tr -d ',')
  ok "Docker $DOCKER_VERSION disponível (opcional — pode usar npm start sem Docker)"
else
  info "Docker não encontrado. Você pode usar ${CYAN}npm start${RESET} diretamente sem Docker."
fi

# ─── Sumário Final ──────────────────────────────────────────────────────────
echo ""
line
echo -e "${BOLD}${GREEN}  🎉 Instalação concluída com sucesso!${RESET}"
line
echo ""
echo -e "${BOLD}  PRÓXIMOS PASSOS:${RESET}"
echo ""
echo -e "  ${YELLOW}1.${RESET} Configurar chaves de API no .env:"
echo -e "     ${CYAN}nano .env${RESET}"
echo -e "     → Mínimo necessário: GOOGLE_AI_API_KEY (cobre 5 das 7 etapas)"
echo ""
echo -e "  ${YELLOW}2.${RESET} Iniciar o servidor:"
echo -e "     ${CYAN}npm start${RESET}"
echo -e "     → Servidor: http://localhost:3000"
echo ""
echo -e "  ${YELLOW}3.${RESET} (Opcional) Testar APIs configuradas:"
echo -e "     ${CYAN}node run-tests.js${RESET}"
echo ""
echo -e "  ${YELLOW}4.${RESET} Publicar no GitHub:"
echo -e "     ${CYAN}cat GITHUB-UPLOAD-GUIDE.md${RESET}"
echo ""
echo -e "  ${YELLOW}5.${RESET} Ver documentação completa:"
echo -e "     ${CYAN}cat docs/GETTING_STARTED.md${RESET}"
echo ""
line
echo -e "${BOLD}  Diretório do projeto: ${CYAN}$PROJECT_DIR${RESET}"
echo -e "${BOLD}  Servidor local:       ${CYAN}http://localhost:3000${RESET}"
line
echo ""
