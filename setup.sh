#!/usr/bin/env bash
# ============================================================
# VideoForge AI — Interactive Setup Wizard
# Usage: bash setup.sh
# Supports: macOS, Linux (Ubuntu/Debian/Fedora/Arch), Windows (WSL)
# ============================================================

set -euo pipefail

# ─── Colors ──────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m' # No Color

# ─── Helpers ─────────────────────────────────────────────────
info()    { echo -e "${BLUE}[INFO]${NC}  $*"; }
success() { echo -e "${GREEN}[OK]${NC}    $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error()   { echo -e "${RED}[ERROR]${NC} $*"; }
step()    { echo -e "\n${BOLD}${CYAN}━━━ $* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"; }
prompt()  { echo -e "${YELLOW}[INPUT]${NC} $*"; }

# ─── Banner ───────────────────────────────────────────────────
print_banner() {
    echo -e "${BOLD}${CYAN}"
    echo "  ╔══════════════════════════════════════════════╗"
    echo "  ║        VideoForge AI — Setup Wizard          ║"
    echo "  ║   AI Video Generation Pipeline v1.0.0        ║"
    echo "  ╚══════════════════════════════════════════════╝"
    echo -e "${NC}"
}

# ─── OS Detection ─────────────────────────────────────────────
detect_os() {
    if [[ "$OSTYPE" == "darwin"* ]]; then
        OS="macos"
    elif [[ -f /etc/debian_version ]]; then
        OS="debian"
    elif [[ -f /etc/fedora-release ]]; then
        OS="fedora"
    elif [[ -f /etc/arch-release ]]; then
        OS="arch"
    elif [[ -n "${WSL_DISTRO_NAME:-}" ]]; then
        OS="wsl"
    else
        OS="linux"
    fi
    info "Detected OS: $OS"
}

# ─── Dependency Checks ────────────────────────────────────────
check_node() {
    if command -v node &>/dev/null; then
        NODE_VERSION=$(node --version | sed 's/v//')
        MAJOR=$(echo "$NODE_VERSION" | cut -d. -f1)
        if [[ "$MAJOR" -ge 18 ]]; then
            success "Node.js $NODE_VERSION is installed"
            return 0
        else
            warn "Node.js $NODE_VERSION found — version 18+ required"
            return 1
        fi
    else
        warn "Node.js not found"
        return 1
    fi
}

install_node() {
    info "Installing Node.js 18 LTS..."
    case "$OS" in
        macos)
            if command -v brew &>/dev/null; then
                brew install node@18
                brew link node@18 --force --overwrite
            else
                error "Homebrew not found. Install from https://brew.sh then run brew install node"
                exit 1
            fi
            ;;
        debian|wsl)
            curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
            sudo apt-get install -y nodejs
            ;;
        fedora)
            sudo dnf install -y nodejs
            ;;
        arch)
            sudo pacman -S --noconfirm nodejs npm
            ;;
        *)
            error "Cannot auto-install Node.js on your OS. Please install manually: https://nodejs.org"
            exit 1
            ;;
    esac
}

check_ffmpeg() {
    if command -v ffmpeg &>/dev/null; then
        FFMPEG_VERSION=$(ffmpeg -version 2>&1 | head -1 | awk '{print $3}')
        success "FFmpeg $FFMPEG_VERSION is installed"
        return 0
    else
        warn "FFmpeg not found"
        return 1
    fi
}

install_ffmpeg() {
    info "Installing FFmpeg..."
    case "$OS" in
        macos)
            brew install ffmpeg
            ;;
        debian|wsl)
            sudo apt-get update && sudo apt-get install -y ffmpeg
            ;;
        fedora)
            sudo dnf install -y ffmpeg
            ;;
        arch)
            sudo pacman -S --noconfirm ffmpeg
            ;;
        *)
            error "Cannot auto-install FFmpeg on your OS."
            echo "Download from: https://ffmpeg.org/download.html"
            exit 1
            ;;
    esac
}

check_git() {
    if command -v git &>/dev/null; then
        success "Git $(git --version | awk '{print $3}') is installed"
        return 0
    else
        return 1
    fi
}

# ─── Directory Setup ──────────────────────────────────────────
create_directories() {
    step "Creating Required Directories"
    
    dirs=(
        "uploads/images"
        "uploads/audio"
        "uploads/video"
        "uploads/animations"
        "uploads/temp"
        "logs"
        "data/projects"
        "data/logs"
    )
    
    for dir in "${dirs[@]}"; do
        mkdir -p "$dir"
        # Create .gitkeep so empty dirs are tracked
        touch "$dir/.gitkeep"
        success "Created $dir/"
    done
}

# ─── Environment Configuration ────────────────────────────────
setup_env() {
    step "Configuring Environment"
    
    if [[ -f ".env" ]]; then
        prompt ".env file already exists. Overwrite? (y/N): "
        read -r OVERWRITE
        if [[ "$OVERWRITE" != "y" && "$OVERWRITE" != "Y" ]]; then
            info "Keeping existing .env"
            return 0
        fi
    fi
    
    cp .env.example .env
    success "Created .env from .env.example"
    
    # Generate ENCRYPTION_SECRET
    ENCRYPTION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
    
    # Replace placeholder in .env
    if [[ "$OS" == "macos" ]]; then
        sed -i '' "s/ENCRYPTION_SECRET=.*/ENCRYPTION_SECRET=$ENCRYPTION_SECRET/" .env
    else
        sed -i "s/ENCRYPTION_SECRET=.*/ENCRYPTION_SECRET=$ENCRYPTION_SECRET/" .env
    fi
    success "Generated and set ENCRYPTION_SECRET"
    
    echo ""
    echo -e "${BOLD}API Keys Configuration${NC}"
    echo "VideoForge AI requires at least a Google Cloud API key for stages 1-3 and 5."
    echo "You can configure additional APIs later via the web interface."
    echo ""
    
    prompt "Enter your Google Cloud API Key (or press Enter to skip): "
    read -r GOOGLE_KEY
    
    if [[ -n "$GOOGLE_KEY" ]]; then
        if [[ "$OS" == "macos" ]]; then
            sed -i '' "s/GOOGLE_API_KEY=.*/GOOGLE_API_KEY=$GOOGLE_KEY/" .env
        else
            sed -i "s/GOOGLE_API_KEY=.*/GOOGLE_API_KEY=$GOOGLE_KEY/" .env
        fi
        success "Google API key configured"
    else
        warn "No Google API key provided. Add it to .env before running the pipeline."
    fi
    
    prompt "Enter your Google Cloud Project ID (or press Enter to skip): "
    read -r PROJECT_ID
    
    if [[ -n "$PROJECT_ID" ]]; then
        if [[ "$OS" == "macos" ]]; then
            sed -i '' "s/GOOGLE_CLOUD_PROJECT_ID=.*/GOOGLE_CLOUD_PROJECT_ID=$PROJECT_ID/" .env
        else
            sed -i "s/GOOGLE_CLOUD_PROJECT_ID=.*/GOOGLE_CLOUD_PROJECT_ID=$PROJECT_ID/" .env
        fi
        success "Google Cloud Project ID configured"
    fi
    
    echo ""
    echo -e "${YELLOW}Optional APIs${NC} (configure these via the web UI after first launch):"
    echo "  • Runway Gen-3 (animation) — https://app.runwayml.com/settings"
    echo "  • Mureka (music)           — https://www.mureka.ai/settings"
    echo "  • ElevenLabs (narration)   — https://elevenlabs.io/app/settings"
    echo "  • OpenAI                   — https://platform.openai.com/api-keys"
    echo ""
}

# ─── npm install ──────────────────────────────────────────────
install_dependencies() {
    step "Installing Node.js Dependencies"
    
    if [[ -d "node_modules" ]]; then
        prompt "node_modules exists. Reinstall? (y/N): "
        read -r REINSTALL
        if [[ "$REINSTALL" != "y" && "$REINSTALL" != "Y" ]]; then
            info "Skipping npm install"
            return 0
        fi
        rm -rf node_modules
    fi
    
    npm install
    success "Dependencies installed"
}

# ─── Prisma / Database ────────────────────────────────────────
setup_database() {
    step "Setting Up Database"
    
    # Check if Prisma is available
    if [[ -f "prisma/schema.prisma" ]]; then
        info "Generating Prisma client..."
        npx prisma generate 2>/dev/null || warn "Prisma generate failed — skipping (OK for SQLite dev mode)"
    fi
    
    success "Database configuration complete"
    info "The application uses SQLite by default (no setup required)"
    info "For PostgreSQL, update DATABASE_URL in .env and run: npm run db:migrate"
}

# ─── Final Verification ───────────────────────────────────────
verify_setup() {
    step "Verifying Installation"
    
    # Check node
    check_node && success "Node.js ✓" || error "Node.js check failed"
    
    # Check ffmpeg
    check_ffmpeg && success "FFmpeg ✓" || warn "FFmpeg not found — Stage 7 (compilation) will fail"
    
    # Check .env
    if [[ -f ".env" ]]; then
        success ".env file ✓"
    else
        error ".env file missing"
    fi
    
    # Check required dirs
    for dir in uploads/images uploads/audio uploads/video logs; do
        if [[ -d "$dir" ]]; then
            success "$dir/ ✓"
        else
            warn "$dir/ missing"
        fi
    done
    
    # Check ENCRYPTION_SECRET
    if grep -q "ENCRYPTION_SECRET=" .env && ! grep -q "ENCRYPTION_SECRET=$" .env; then
        success "ENCRYPTION_SECRET ✓"
    else
        error "ENCRYPTION_SECRET not set in .env"
    fi
}

# ─── Print Next Steps ─────────────────────────────────────────
print_next_steps() {
    echo ""
    echo -e "${BOLD}${GREEN}═══════════════════════════════════════════${NC}"
    echo -e "${BOLD}${GREEN}  Setup complete! Next steps:${NC}"
    echo -e "${BOLD}${GREEN}═══════════════════════════════════════════${NC}"
    echo ""
    echo -e "  ${BOLD}1. Start the server:${NC}"
    echo -e "     ${CYAN}npm start${NC}           # production mode"
    echo -e "     ${CYAN}npm run dev${NC}         # development (hot-reload)"
    echo ""
    echo -e "  ${BOLD}2. Open in browser:${NC}"
    echo -e "     ${CYAN}http://localhost:3000${NC}"
    echo ""
    echo -e "  ${BOLD}3. Configure APIs (if not done above):${NC}"
    echo -e "     Click ${CYAN}API Settings${NC} in the web interface"
    echo -e "     Or edit ${CYAN}.env${NC} directly"
    echo ""
    echo -e "  ${BOLD}4. Test your setup:${NC}"
    echo -e "     ${CYAN}npm run test:health${NC}   # quick health check"
    echo -e "     ${CYAN}npm run test:apis${NC}     # test API connections"
    echo ""
    echo -e "  ${BOLD}5. Generate your first video:${NC}"
    echo -e "     Click ${CYAN}New Project${NC} and enter a prompt!"
    echo ""
    echo -e "  ${BOLD}📚 Documentation:${NC}"
    echo -e "     ${CYAN}INSTALLATION.md${NC}  — Detailed setup guide"
    echo -e "     ${CYAN}SETUP_APIS.md${NC}    — API key acquisition guide"
    echo -e "     ${CYAN}docs/API.md${NC}      — REST API reference"
    echo ""
    echo -e "${BOLD}${CYAN}  Happy video generating! 🎬${NC}"
    echo ""
}

# ─── Main ─────────────────────────────────────────────────────
main() {
    print_banner
    detect_os
    
    step "Checking Prerequisites"
    
    # Node.js
    if ! check_node; then
        prompt "Node.js 18+ is required. Install now? (Y/n): "
        read -r INSTALL_NODE
        if [[ "$INSTALL_NODE" != "n" && "$INSTALL_NODE" != "N" ]]; then
            install_node
            check_node || { error "Node.js installation failed. Please install manually."; exit 1; }
        else
            error "Node.js 18+ is required. Please install it and run setup again."
            exit 1
        fi
    fi
    
    # FFmpeg
    if ! check_ffmpeg; then
        prompt "FFmpeg is required for video compilation. Install now? (Y/n): "
        read -r INSTALL_FFMPEG
        if [[ "$INSTALL_FFMPEG" != "n" && "$INSTALL_FFMPEG" != "N" ]]; then
            install_ffmpeg
            check_ffmpeg || warn "FFmpeg installation may have failed. Check manually."
        else
            warn "Skipping FFmpeg install. Stage 7 (video compilation) will fail without it."
        fi
    fi
    
    # Git
    check_git || warn "Git not found — not required to run, but needed for updates"
    
    # Create directories
    create_directories
    
    # Install npm dependencies
    install_dependencies
    
    # Configure environment
    setup_env
    
    # Setup database
    setup_database
    
    # Final verification
    verify_setup
    
    # Print next steps
    print_next_steps
}

# Run
main "$@"
