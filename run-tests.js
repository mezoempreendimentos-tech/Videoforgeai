/**
 * VideoForge AI — Test Runner
 * =============================
 * Script de testes completo para verificar o sistema antes de executar.
 *
 * Executa:
 *   1. Verificação de dependências (Node.js, FFmpeg, pacotes npm)
 *   2. Verificação de variáveis de ambiente
 *   3. Testes de conexão com todas as APIs configuradas
 *   4. Verificação de diretórios de saída
 *   5. Teste de criptografia
 *   6. Estimativa de custo para projeto de exemplo
 *
 * Uso:
 *   node run-tests.js          — todos os testes
 *   node run-tests.js --quick  — apenas env vars e deps
 *   node run-tests.js --apis   — apenas APIs
 *   node run-tests.js --cost   — apenas estimativa de custo
 */

'use strict';

require('dotenv').config();

const fs   = require('fs');
const path = require('path');

// ─── Formatação ───────────────────────────────────────────────────────────────

const C = {
  reset  : '\x1b[0m',  green  : '\x1b[32m',  red    : '\x1b[31m',
  yellow : '\x1b[33m', blue   : '\x1b[34m',   cyan   : '\x1b[36m',
  bold   : '\x1b[1m',  dim    : '\x1b[2m',    magenta: '\x1b[35m',
};

const ok    = (m) => `  ${C.green}✓${C.reset} ${m}`;
const fail  = (m) => `  ${C.red}✗${C.reset} ${m}`;
const warn  = (m) => `  ${C.yellow}⚠${C.reset} ${m}`;
const info  = (m) => `  ${C.blue}ℹ${C.reset} ${m}`;
const title = (m) => `\n${C.bold}${C.cyan}▶ ${m}${C.reset}\n`;
const sep   = ()   => console.log(`  ${C.dim}${'─'.repeat(55)}${C.reset}`);

// ─── Seção 1: Dependências ────────────────────────────────────────────────────

async function checkDependencies() {
  console.log(title('Dependências do Sistema'));

  const checks = [
    {
      name: 'Node.js versão',
      fn: () => {
        const [major] = process.versions.node.split('.').map(Number);
        if (major < 18) throw new Error(`Node.js ${process.version} — necessário v18+`);
        return `Node.js ${process.version}`;
      },
    },
    {
      name: 'FFmpeg',
      fn: () => {
        const { execSync } = require('child_process');
        const v = execSync('ffmpeg -version 2>&1', { encoding: 'utf8' }).match(/ffmpeg version (\S+)/);
        return `FFmpeg ${v?.[1] || 'encontrado'}`;
      },
    },
    {
      name: 'package.json presente',
      fn: () => {
        const pkgPath = path.join(__dirname, 'package.json');
        if (!fs.existsSync(pkgPath)) throw new Error('package.json não encontrado');
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        return `${pkg.name} v${pkg.version}`;
      },
    },
    {
      name: 'node_modules instalados',
      fn: () => {
        const nmPath = path.join(__dirname, 'node_modules');
        if (!fs.existsSync(nmPath)) throw new Error('node_modules não encontrado — execute: npm install');
        const count = fs.readdirSync(nmPath).length;
        return `${count} pacotes instalados`;
      },
    },
    {
      name: 'Diretório data/',
      fn: () => {
        const dirs = ['data', 'data/output', 'data/logs', 'data/projects'].map(d => path.join(__dirname, d));
        dirs.forEach(d => fs.mkdirSync(d, { recursive: true }));
        return `${dirs.length} diretórios verificados/criados`;
      },
    },
    {
      name: '.env arquivo',
      fn: () => {
        const envPath = path.join(__dirname, '.env');
        if (!fs.existsSync(envPath)) {
          const examplePath = path.join(__dirname, '.env.example');
          if (fs.existsSync(examplePath)) {
            throw new Error('.env não encontrado — copie: cp .env.example .env');
          }
          throw new Error('.env não encontrado');
        }
        const lines = fs.readFileSync(envPath, 'utf8').split('\n').filter(l => l && !l.startsWith('#'));
        return `${lines.length} variáveis definidas`;
      },
    },
  ];

  let passed = 0;
  for (const check of checks) {
    try {
      const result = await check.fn();
      console.log(ok(`${check.name}: ${C.dim}${result}${C.reset}`));
      passed++;
    } catch (err) {
      console.log(fail(`${check.name}: ${err.message}`));
    }
  }
  return { passed, total: checks.length };
}

// ─── Seção 2: Variáveis de Ambiente ──────────────────────────────────────────

async function checkEnvVars() {
  console.log(title('Variáveis de Ambiente'));

  const vars = [
    // Obrigatórias para funcionalidade mínima
    { name: 'GOOGLE_AI_API_KEY',           required: true,  label: 'Google Gemini (Etapas 1, 2, 5 script)' },
    { name: 'ENCRYPTION_SECRET',           required: true,  label: 'Criptografia de chaves' },
    { name: 'PORT',                        required: false, label: 'Porta do servidor (padrão: 3000)' },
    { name: 'NODE_ENV',                    required: false, label: 'Ambiente (development/production)' },

    // Google Cloud (para Imagen, TTS, Vision)
    { name: 'GOOGLE_CLOUD_PROJECT_ID',     required: false, label: 'Google Cloud — Imagen, TTS, Vision' },
    { name: 'GOOGLE_CLOUD_KEY_JSON',       required: false, label: 'Service Account JSON (alternativa a arquivo)' },
    { name: 'GOOGLE_APPLICATION_CREDENTIALS', required: false, label: 'Path para Service Account JSON' },

    // APIs opcionais
    { name: 'OPENAI_API_KEY',              required: false, label: 'OpenAI GPT-4o + DALL-E 3 (fallback)' },
    { name: 'ANTHROPIC_API_KEY',           required: false, label: 'Claude 3.5 Sonnet (fallback)' },
    { name: 'ELEVENLABS_API_KEY',          required: false, label: 'ElevenLabs TTS (narração expressiva)' },
    { name: 'RUNWAY_API_KEY',              required: false, label: 'Runway Gen-3 (animação)' },
    { name: 'MUREKA_API_KEY',              required: false, label: 'Mureka (música instrumental)' },
    { name: 'STABILITY_API_KEY',           required: false, label: 'Stability AI SDXL (imagens — fallback)' },
    { name: 'REPLICATE_API_TOKEN',         required: false, label: 'Replicate Flux/SVD (fallback)' },
    { name: 'HUGGINGFACE_API_TOKEN',       required: false, label: 'HuggingFace (fallback gratuito)' },
    { name: 'REDIS_URL',                   required: false, label: 'Redis para fila de jobs (opcional)' },
  ];

  let configured = 0;
  let requiredMissing = 0;

  for (const v of vars) {
    const value = process.env[v.name];
    const masked = value ? '✓ configurada' : 'não definida';

    if (value) {
      configured++;
      console.log(ok(`${v.name}: ${C.dim}${masked} — ${v.label}${C.reset}`));
    } else if (v.required) {
      requiredMissing++;
      console.log(fail(`${v.name}: ${C.red}OBRIGATÓRIA — ${v.label}${C.reset}`));
    } else {
      console.log(warn(`${v.name}: ${C.dim}${masked} — ${v.label}${C.reset}`));
    }
  }

  sep();
  console.log(info(`${configured}/${vars.length} variáveis configuradas`));
  if (requiredMissing > 0) {
    console.log(fail(`${requiredMissing} variáveis OBRIGATÓRIAS ausentes — sistema não funcionará`));
  }

  return { passed: configured, total: vars.length, requiredMissing };
}

// ─── Seção 3: Testes de API ───────────────────────────────────────────────────

async function checkAPIs() {
  console.log(title('Conexão com APIs'));

  const { runTests, printReport } = require('./api-test-suite');
  const results = await runTests([]);
  return printReport(results);
}

// ─── Seção 4: Criptografia ────────────────────────────────────────────────────

async function checkCrypto() {
  console.log(title('Sistema de Criptografia'));

  try {
    const { encrypt, decrypt, encryptObject, decryptObject, maskKey } = require('./src/utils/crypto');

    const testKey    = 'sk-test-api-key-1234567890abcdef';
    const encrypted  = encrypt(testKey);
    const decrypted  = decrypt(encrypted);
    const match      = decrypted === testKey;

    if (!match) throw new Error('Descriptografia retornou valor incorreto');
    console.log(ok(`Encrypt/decrypt AES-256-GCM: ${C.dim}funcionando${C.reset}`));

    const obj    = { googleKey: 'ABCDEF123456', openaiKey: 'sk-test-789' };
    const encObj = encryptObject(obj);
    const decObj = decryptObject(encObj);
    const objMatch = decObj.googleKey === obj.googleKey && decObj.openaiKey === obj.openaiKey;

    if (!objMatch) throw new Error('encryptObject/decryptObject falhou');
    console.log(ok(`Encrypt/decrypt de objetos: ${C.dim}funcionando${C.reset}`));
    console.log(ok(`Mascaramento de chaves: ${C.dim}${maskKey(testKey)}${C.reset}`));

    return { passed: 3, total: 3 };
  } catch (err) {
    console.log(fail(`Criptografia: ${err.message}`));
    if (err.message.includes('ENCRYPTION_SECRET')) {
      console.log(info('Gere uma chave com: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64url\'))"'));
    }
    return { passed: 0, total: 3 };
  }
}

// ─── Seção 5: Estimativa de Custo ────────────────────────────────────────────

async function checkCostEstimate() {
  console.log(title('Estimativa de Custo — Projeto de Exemplo'));

  try {
    const quotaManager = require('./src/utils/quota-manager');

    const projects = [
      {
        label: 'Conto infantil (60s, estático, narração + música)',
        config: { numScenes: 8, duration: 60, audioOptions: ['narration', 'music'], animationType: 'static' },
        apis: { step1: 'google-gemini', step3: 'google-imagen', step5: 'google-tts', step6: 'mureka' },
      },
      {
        label: 'Vídeo corporativo (120s, dinâmico, só música)',
        config: { numScenes: 15, duration: 120, audioOptions: ['music'], animationType: 'dynamic' },
        apis: { step1: 'google-gemini', step3: 'google-imagen', step4: 'runway', step6: 'mureka' },
      },
      {
        label: 'Documentário (300s, estático, narração)',
        config: { numScenes: 38, duration: 300, audioOptions: ['narration'], animationType: 'static' },
        apis: { step1: 'google-gemini', step3: 'google-imagen', step5: 'google-tts' },
      },
    ];

    for (const project of projects) {
      const estimate = quotaManager.estimateProjectCost(project.config, project.apis);
      console.log(`\n  ${C.bold}${project.label}${C.reset}`);
      for (const item of estimate.breakdown) {
        console.log(`    ${C.dim}${item.step}:${C.reset} ${item.api} — ${C.yellow}${item.cost}${C.reset}`);
      }
      console.log(info(`  Total estimado: ${C.bold}$${estimate.totalUSD} USD${C.reset} (~R$ ${estimate.totalBRL})`));
    }

    return { passed: 3, total: 3 };
  } catch (err) {
    console.log(fail(`Estimativa: ${err.message}`));
    return { passed: 0, total: 3 };
  }
}

// ─── Runner Principal ─────────────────────────────────────────────────────────

async function main() {
  const args  = process.argv.slice(2);
  const quick = args.includes('--quick');
  const apisOnly  = args.includes('--apis');
  const costOnly  = args.includes('--cost');

  console.log(`\n${C.bold}${C.magenta}╔══════════════════════════════════════════╗${C.reset}`);
  console.log(`${C.bold}${C.magenta}║   VideoForge AI — Sistema de Testes      ║${C.reset}`);
  console.log(`${C.bold}${C.magenta}╚══════════════════════════════════════════╝${C.reset}`);
  console.log(`  ${C.dim}${new Date().toLocaleString('pt-BR')}${C.reset}\n`);

  const allResults = [];

  if (!apisOnly && !costOnly) {
    allResults.push(await checkDependencies());
    allResults.push(await checkEnvVars());
    allResults.push(await checkCrypto());
  }

  if (!quick && !costOnly) {
    allResults.push(await checkAPIs());
  }

  if (!quick && !apisOnly) {
    allResults.push(await checkCostEstimate());
  }

  // Resumo final
  const totalPassed = allResults.reduce((sum, r) => sum + (r.passed || 0), 0);
  const totalTests  = allResults.reduce((sum, r) => sum + (r.total || 0), 0);
  const requiredFailed = allResults.some(r => r.requiredMissing > 0);
  const canRun = allResults.find(r => 'canRun' in r)?.canRun;

  console.log(`\n${C.bold}${'═'.repeat(58)}${C.reset}`);
  console.log(`${C.bold}Resumo Final: ${C.green}${totalPassed}${C.reset} passaram | ${C.red}${totalTests - totalPassed}${C.reset} falharam`);

  if (requiredFailed) {
    console.log(fail(`${C.bold}Variáveis obrigatórias ausentes — configure o .env antes de continuar${C.reset}`));
  } else if (canRun === false) {
    console.log(warn(`APIs mínimas não configuradas — configure pelo menos Gemini + Imagen`));
  } else {
    console.log(`${C.green}${C.bold}  ✓ Sistema está pronto para execução!${C.reset}`);
    console.log(info(`Inicie com: ${C.cyan}npm start${C.reset} ou ${C.cyan}npm run dev${C.reset}`));
  }

  console.log(`${'═'.repeat(58)}\n`);
  process.exit(requiredFailed ? 1 : 0);
}

main().catch(err => {
  console.error('\n' + fail(`Erro inesperado: ${err.message}`));
  process.exit(2);
});
