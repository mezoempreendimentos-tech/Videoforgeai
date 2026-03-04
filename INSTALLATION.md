# Installation Guide

Complete step-by-step instructions to set up VideoForge AI on your local machine.

## Table of Contents

- [Prerequisites](#prerequisites)
- [macOS](#macos)
- [Linux (Ubuntu/Debian)](#linux-ubuntudebian)
- [Windows](#windows)
- [Docker (All Platforms)](#docker-all-platforms)
- [Configuration](#configuration)
- [Verifying the Installation](#verifying-the-installation)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

Before starting, ensure you have the following:

| Requirement | Version | Purpose |
|-------------|---------|---------|
| Node.js | 18.x or higher | Runtime |
| npm | 8.x or higher | Package manager |
| FFmpeg | 4.x or higher | Video compilation (Stage 7) |
| Git | Any recent | Cloning the repository |
| Google Cloud account | — | Primary AI APIs (minimum required) |

**Minimum hardware:**
- 4 GB RAM (8 GB recommended for long videos)
- 10 GB free disk space (for generated assets)
- Stable internet connection (for API calls)

---

## macOS

### Step 1: Install Homebrew (if not installed)

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

### Step 2: Install Node.js and FFmpeg

```bash
brew install node ffmpeg
```

### Step 3: Verify installations

```bash
node --version    # Should print v18.x.x or higher
npm --version     # Should print 8.x.x or higher
ffmpeg -version   # Should print ffmpeg version 4.x or higher
```

### Step 4: Clone and install

```bash
git clone https://github.com/your-username/videoforge-ai.git
cd videoforge-ai
npm install
```

### Step 5: Configure environment

```bash
cp .env.example .env
open -e .env   # Opens in TextEdit, or use: nano .env
```

Add your API keys. At minimum, set `GOOGLE_API_KEY`.

### Step 6: Start the application

```bash
npm start
# Or for development with hot-reload:
npm run dev
```

Open your browser at **http://localhost:3000**

---

## Linux (Ubuntu/Debian)

### Step 1: Update system packages

```bash
sudo apt-get update && sudo apt-get upgrade -y
```

### Step 2: Install Node.js 18+

```bash
# Using NodeSource (recommended)
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Verify
node --version
npm --version
```

### Step 3: Install FFmpeg

```bash
sudo apt-get install -y ffmpeg

# Verify
ffmpeg -version
```

### Step 4: Install Git (if not installed)

```bash
sudo apt-get install -y git
```

### Step 5: Clone and install

```bash
git clone https://github.com/your-username/videoforge-ai.git
cd videoforge-ai
npm install
```

### Step 6: Configure environment

```bash
cp .env.example .env
nano .env
```

Add your API keys. At minimum, set `GOOGLE_API_KEY`.

### Step 7: Create required directories

```bash
mkdir -p uploads/{images,audio,video,animations,temp}
chmod 755 uploads
```

### Step 8: Start the application

```bash
npm start
# Or as a background process:
nohup npm start > logs/app.log 2>&1 &
```

Open your browser at **http://localhost:3000**

#### Optional: Run as a systemd service

```bash
# Create service file
sudo nano /etc/systemd/system/videoforge.service
```

Paste the following:

```ini
[Unit]
Description=VideoForge AI Server
After=network.target

[Service]
Type=simple
User=your-username
WorkingDirectory=/path/to/videoforge-ai
ExecStart=/usr/bin/node server.js
Restart=on-failure
Environment=NODE_ENV=production
EnvironmentFile=/path/to/videoforge-ai/.env

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable videoforge
sudo systemctl start videoforge
sudo systemctl status videoforge
```

---

## Windows

### Step 1: Install Node.js

1. Go to [nodejs.org](https://nodejs.org/en/download/)
2. Download the **Windows Installer (.msi)** for Node.js 18 LTS
3. Run the installer, accepting all defaults
4. Restart your terminal (Command Prompt or PowerShell)

```powershell
node --version   # Verify: should show v18.x.x
npm --version    # Verify: should show 8.x.x or higher
```

### Step 2: Install FFmpeg

**Option A — Using winget (Windows 10/11):**
```powershell
winget install Gyan.FFmpeg
```

**Option B — Manual install:**
1. Download from [https://www.gyan.dev/ffmpeg/builds/](https://www.gyan.dev/ffmpeg/builds/) — choose `ffmpeg-release-essentials.zip`
2. Extract to `C:\ffmpeg`
3. Add `C:\ffmpeg\bin` to your system PATH:
   - Open **System Properties** → **Advanced** → **Environment Variables**
   - Under **System variables**, select **Path** → **Edit** → **New**
   - Add `C:\ffmpeg\bin`
4. Restart your terminal and verify: `ffmpeg -version`

### Step 3: Install Git

Download from [https://git-scm.com/download/win](https://git-scm.com/download/win) and install with defaults.

### Step 4: Clone and install

Open **Command Prompt** or **PowerShell**:

```powershell
git clone https://github.com/your-username/videoforge-ai.git
cd videoforge-ai
npm install
```

### Step 5: Configure environment

```powershell
copy .env.example .env
notepad .env   # Edit with Notepad
```

Add your API keys. At minimum, set `GOOGLE_API_KEY`.

### Step 6: Create required directories

```powershell
mkdir uploads\images, uploads\audio, uploads\video, uploads\animations, uploads\temp
```

### Step 7: Start the application

```powershell
npm start
```

Open your browser at **http://localhost:3000**

> **Windows Tip**: If you encounter `EACCES` permission errors, run PowerShell as Administrator.

---

## Docker (All Platforms)

The easiest way to get started — Docker handles Node.js, FFmpeg, PostgreSQL, and Redis automatically.

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows/Mac) or Docker Engine (Linux)
- [Docker Compose](https://docs.docker.com/compose/install/) (included in Docker Desktop)

### Step 1: Clone the repository

```bash
git clone https://github.com/your-username/videoforge-ai.git
cd videoforge-ai
```

### Step 2: Configure environment

```bash
cp .env.example .env
# Edit .env with your API keys
```

### Step 3: Start with Docker Compose

**Development (with hot-reload):**
```bash
docker-compose -f docker-compose.dev.yml up -d
```

**Production:**
```bash
docker-compose up -d
```

### Step 4: Verify all services are running

```bash
docker-compose ps
# Should show: app, postgres, redis all as "Up"
```

### Step 5: View logs

```bash
docker-compose logs -f app        # Application logs
docker-compose logs -f postgres   # Database logs
```

Open your browser at **http://localhost:3000**

### Stopping services

```bash
docker-compose down              # Stop and remove containers
docker-compose down -v           # Also remove volumes (clears database)
```

---

## Configuration

### The `.env` file

After copying `.env.example` to `.env`, configure the following:

**Minimum required:**
```env
# Server
PORT=3000
NODE_ENV=development
ENCRYPTION_SECRET=your-random-32-char-secret-here

# Google (minimum for stages 1, 2, 3, 5)
GOOGLE_API_KEY=AIza...
GOOGLE_CLOUD_PROJECT_ID=your-project-id
GOOGLE_CLOUD_LOCATION=us-central1
```

**For full pipeline (all 7 stages):**
```env
# Animation (Stage 4)
RUNWAY_API_KEY=key_...
PIKA_API_KEY=...

# Music (Stage 6)
MUREKA_API_KEY=sk-...

# Optional narration fallback (Stage 5)
ELEVENLABS_API_KEY=sk_...
```

### Generating the ENCRYPTION_SECRET

```bash
# On Linux/Mac
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# On Windows (PowerShell)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the output and paste it as the `ENCRYPTION_SECRET` value.

### Storage configuration

By default, assets are stored in `./uploads/` on your local filesystem. For production, configure S3:

```env
STORAGE_DRIVER=s3
AWS_BUCKET_NAME=videoforge-assets
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=...
```

---

## Verifying the Installation

### Run the built-in diagnostic

```bash
npm run test:health
```

This checks:
- ✅ Node.js version
- ✅ FFmpeg availability
- ✅ Required directories exist
- ✅ `.env` file is present
- ✅ ENCRYPTION_SECRET is set
- ✅ Google API connectivity (if key is set)

### Manual verification

```bash
# 1. Server starts successfully
npm start
# Expected: "VideoForge AI running on port 3000"

# 2. Health endpoint responds
curl http://localhost:3000/health
# Expected: {"status":"ok","version":"1.0.0"}

# 3. API test (replace with your key)
curl -X POST http://localhost:3000/api/test-api/gemini \
  -H "Content-Type: application/json" \
  -d '{"apiKey":"YOUR_GOOGLE_API_KEY"}'
# Expected: {"success":true,"latency":245}
```

---

## Troubleshooting

### `npm install` fails

```bash
# Clear npm cache and retry
npm cache clean --force
rm -rf node_modules package-lock.json
npm install
```

### `ffmpeg: command not found`

Ensure FFmpeg is in your system PATH. Verify with:
```bash
which ffmpeg   # Linux/Mac
where ffmpeg   # Windows
```

### Port 3000 already in use

Change the port in `.env`:
```env
PORT=3001
```

Or find and kill the process using port 3000:
```bash
# Linux/Mac
lsof -ti:3000 | xargs kill -9

# Windows
netstat -ano | findstr :3000
taskkill /PID <PID> /F
```

### `ENCRYPTION_SECRET` errors

Ensure the secret is exactly 32+ random characters and matches exactly between restarts. Changing it invalidates all stored encrypted keys.

### Docker containers fail to start

```bash
# Check logs for the failing container
docker-compose logs app
docker-compose logs postgres

# Reset everything and start fresh
docker-compose down -v
docker-compose up -d
```

---

For more troubleshooting help, see [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) or [open an issue](https://github.com/your-username/videoforge-ai/issues).
