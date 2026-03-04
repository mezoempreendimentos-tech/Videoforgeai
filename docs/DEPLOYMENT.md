# Deployment Guide

Guide for deploying VideoForge AI to production environments.

## Table of Contents

- [Infrastructure Requirements](#infrastructure-requirements)
- [Deployment Options](#deployment-options)
- [Docker Compose (VPS)](#docker-compose-vps)
- [Environment Configuration](#environment-configuration)
- [Reverse Proxy (Nginx)](#reverse-proxy-nginx)
- [SSL/HTTPS](#sslhttps)
- [Process Management](#process-management)
- [Monitoring](#monitoring)
- [Backups](#backups)
- [Scaling](#scaling)
- [Security Hardening](#security-hardening)

---

## Infrastructure Requirements

| Component | Minimum | Recommended |
|-----------|---------|-------------|
| CPU | 2 cores | 4 cores |
| RAM | 4 GB | 8 GB |
| Storage | 50 GB SSD | 200 GB SSD |
| Bandwidth | 100 Mbps | 500 Mbps |
| Node.js | 18.x | 20.x LTS |
| PostgreSQL | 14 | 15 |
| Redis | 6 | 7 |

**Storage note**: Each 60-second video generates approximately 200 MB of assets (images + audio + final video). Plan storage accordingly.

---

## Deployment Options

| Method | Best for | Complexity |
|--------|---------|-----------|
| Docker Compose on VPS | Self-hosted, most control | Low |
| Railway / Render | Managed PaaS | Low |
| AWS ECS / Fargate | Scalable cloud | High |
| Kubernetes | Enterprise scale | Very High |

---

## Docker Compose (VPS)

### Recommended providers

- **DigitalOcean Droplet** — $24/month (4 GB RAM, 2 CPU, 80 GB SSD)
- **Hetzner Cloud** — €8/month (4 GB RAM, 2 CPU, 40 GB SSD)
- **Linode/Akamai** — $24/month (4 GB RAM, 2 CPU, 80 GB SSD)

### Server setup (Ubuntu 22.04)

```bash
# Update system
sudo apt-get update && sudo apt-get upgrade -y

# Install Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker

# Install Docker Compose
sudo apt-get install -y docker-compose-plugin

# Install Nginx (reverse proxy)
sudo apt-get install -y nginx certbot python3-certbot-nginx

# Install FFmpeg
sudo apt-get install -y ffmpeg

# Verify
docker --version
docker compose version
ffmpeg -version
```

### Deploy application

```bash
# Clone repository
git clone https://github.com/your-username/videoforge-ai.git
cd videoforge-ai

# Configure environment
cp .env.example .env
nano .env   # Add production API keys and secrets

# Generate ENCRYPTION_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Copy output to ENCRYPTION_SECRET in .env

# Start all services
docker compose up -d

# Verify all containers are running
docker compose ps

# Check application logs
docker compose logs -f app
```

### Updating the application

```bash
cd /path/to/videoforge-ai

# Pull latest changes
git pull origin main

# Rebuild and restart
docker compose pull
docker compose up -d --build

# Check logs after update
docker compose logs -f app
```

---

## Environment Configuration

### Production `.env` checklist

```env
# ─── Required ─────────────────────────────────────────────
NODE_ENV=production
PORT=3000
ENCRYPTION_SECRET=<64-char random hex string>

# ─── Database ─────────────────────────────────────────────
DATABASE_URL=postgresql://videoforge:<password>@postgres:5432/videoforge
POSTGRES_PASSWORD=<strong random password>

# ─── Redis ────────────────────────────────────────────────
REDIS_URL=redis://redis:6379

# ─── Storage ──────────────────────────────────────────────
# Local (default) — ensure the volume has enough space
STORAGE_DRIVER=local
UPLOAD_DIR=/app/uploads

# Cloud (recommended for production)
# STORAGE_DRIVER=s3
# AWS_BUCKET_NAME=videoforge-production
# AWS_REGION=us-east-1
# AWS_ACCESS_KEY_ID=AKIA...
# AWS_SECRET_ACCESS_KEY=...

# ─── Rate Limiting ────────────────────────────────────────
RATE_LIMIT_WINDOW_MS=900000   # 15 minutes
RATE_LIMIT_MAX=100            # requests per window per IP

# ─── API Keys (configure via UI after deployment) ─────────
# These can also be set here as environment variables
GOOGLE_API_KEY=AIza...
GOOGLE_CLOUD_PROJECT_ID=your-project-id
```

---

## Reverse Proxy (Nginx)

Nginx sits in front of the Node.js app, handles SSL termination and serves as a buffer.

### Configuration

```nginx
# /etc/nginx/sites-available/videoforge
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name yourdomain.com www.yourdomain.com;

    # SSL (configured by Certbot)
    ssl_certificate     /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;

    # Security headers
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options DENY;
    add_header X-Content-Type-Options nosniff;

    # Increase upload limit for large file uploads
    client_max_body_size 100M;

    # WebSocket support (Socket.IO)
    location /socket.io/ {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 86400;     # 24h for long WebSocket connections
    }

    # Application
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;      # 5 min for long API operations
        proxy_connect_timeout 60s;
    }

    # Static assets with caching
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2)$ {
        proxy_pass http://localhost:3000;
        proxy_cache_valid 200 1d;
        add_header Cache-Control "public, immutable, max-age=86400";
    }

    # Logs
    access_log /var/log/nginx/videoforge-access.log;
    error_log  /var/log/nginx/videoforge-error.log;
}
```

```bash
# Enable site
sudo ln -s /etc/nginx/sites-available/videoforge /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

## SSL/HTTPS

```bash
# Obtain SSL certificate from Let's Encrypt
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com

# Auto-renewal (already configured by Certbot, but verify)
sudo certbot renew --dry-run

# Check renewal timer
sudo systemctl status certbot.timer
```

---

## Process Management

If not using Docker, use PM2 to manage the Node.js process:

```bash
npm install -g pm2

# Start application
pm2 start server.js --name videoforge --env production

# Save PM2 configuration
pm2 save

# Auto-start on system boot
pm2 startup systemd
# Follow the command it outputs

# Monitor
pm2 status
pm2 logs videoforge
pm2 monit
```

---

## Monitoring

### Health endpoint monitoring

Set up a free uptime monitor (UptimeRobot, Freshping, Better Uptime):
- URL: `https://yourdomain.com/health`
- Interval: every 1 minute
- Alert: email + Slack on down

### Log monitoring (Docker)

```bash
# Live application logs
docker compose logs -f app

# Rotate logs (add to crontab)
# 0 0 * * * docker compose logs --no-color app > /var/log/videoforge/$(date +%Y%m%d).log 2>&1
```

### Disk space alerts

```bash
# Add to crontab — alert when uploads/ exceeds 80% of disk
# */30 * * * * df /var/lib/docker/volumes | awk 'NR>1{if($5+0 > 80) print "ALERT: Disk " $5 " full"}'
```

---

## Backups

### Database backup

```bash
#!/bin/bash
# /usr/local/bin/backup-videoforge.sh

DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/backups/videoforge"
mkdir -p $BACKUP_DIR

# Dump PostgreSQL
docker compose exec -T postgres pg_dump -U videoforge videoforge \
    | gzip > "$BACKUP_DIR/db_$DATE.sql.gz"

# Backup uploads (generated assets)
tar -czf "$BACKUP_DIR/uploads_$DATE.tar.gz" \
    -C /path/to/videoforge-ai uploads/

# Keep last 7 days of backups
find $BACKUP_DIR -name "*.gz" -mtime +7 -delete

echo "Backup completed: $DATE"
```

```bash
# Make executable and schedule
chmod +x /usr/local/bin/backup-videoforge.sh
# Add to crontab: 0 2 * * * /usr/local/bin/backup-videoforge.sh
```

### Restore from backup

```bash
# Restore database
gunzip -c db_backup.sql.gz | docker compose exec -T postgres psql -U videoforge videoforge

# Restore uploads
tar -xzf uploads_backup.tar.gz -C /path/to/videoforge-ai/
```

---

## Scaling

For high-volume production:

**Horizontal scaling** (multiple app instances):
- Move session state to Redis (already supported)
- Use a load balancer (Nginx upstream, AWS ALB)
- Use shared S3 storage (not local filesystem)

**Vertical scaling** (single instance):
- Increase worker concurrency: `CONCURRENT_JOBS=4` in `.env`
- Use `cluster` mode in PM2: `pm2 start server.js -i max`

---

## Security Hardening

```bash
# Firewall — allow only HTTP, HTTPS, SSH
sudo ufw allow ssh
sudo ufw allow 'Nginx Full'
sudo ufw enable

# Fail2ban — protect against brute force
sudo apt-get install -y fail2ban
sudo systemctl enable fail2ban

# Disable root SSH login
sudo sed -i 's/PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config
sudo systemctl restart sshd

# Keep system updated (automated)
sudo apt-get install -y unattended-upgrades
sudo dpkg-reconfigure unattended-upgrades
```

**Application-level checklist:**
- [ ] `ENCRYPTION_SECRET` is a unique 64-char random hex string
- [ ] `POSTGRES_PASSWORD` is strong and unique (not "secret")
- [ ] Rate limiting is enabled (`RATE_LIMIT_MAX` set)
- [ ] `NODE_ENV=production` is set
- [ ] Log files are in a writable directory with rotation
- [ ] Ports 5432 (PostgreSQL) and 6379 (Redis) are not exposed publicly
