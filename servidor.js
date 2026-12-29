const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const PORT = 8000;
const PUBLIC_DIR = __dirname;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.csv': 'text/csv; charset=utf-8',
    '.sql': 'text/plain; charset=utf-8',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf'
};

// Carrega variáveis do arquivo .env se existir
try {
    require('dotenv').config();
} catch (e) {}

const adminResetPasswordHandler = require('./api/admin-reset-password.js');
const adminUpdateUserHandler = require('./api/admin-update-user.js');

const server = http.createServer((req, res) => {
    // Rota API para redefinição de senha pelo Administrador
    if (req.url.startsWith('/api/admin-reset-password')) {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            req.body = body;
            adminResetPasswordHandler(req, res);
        });
        return;
    }

    // Rota API para aprovar/bloquear ou alterar papel de usuários pelo Administrador
    if (req.url.startsWith('/api/admin-update-user')) {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            req.body = body;
            adminUpdateUserHandler(req, res);
        });
        return;
    }

    // Rota API para registrar assinaturas de Web Push localmente
    if (req.method === 'POST' && req.url.startsWith('/api/register-push')) {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            try {
                const subscriptionData = JSON.parse(body);
                const localFile = path.join(__dirname, 'push_subscriptions.json');
                let existing = [];
                if (fs.existsSync(localFile)) {
                    try { existing = JSON.parse(fs.readFileSync(localFile, 'utf-8')) || []; } catch(e) {}
                }
                // Evita duplicatas pelo endpoint
                existing = existing.filter(item => item.endpoint !== subscriptionData.endpoint);
                existing.push(subscriptionData);

                fs.writeFileSync(localFile, JSON.stringify(existing, null, 2));
                console.log(`✅ [Servidor Local] Assinatura Push salva localmente para a categoria: ${subscriptionData.role}`);

                res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                res.end(JSON.stringify({ success: true, message: 'Assinatura registrada localmente!' }));
            } catch (err) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: err.message }));
            }
        });
        return;
    }

    // Decodifica a URL para lidar com espaços e caracteres especiais (ex: "Abrir.html")
    let reqUrl;
    try {
        reqUrl = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch (err) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('400 - URL Inválida');
        return;
    }

    if (reqUrl === '/' || reqUrl === '') {
        reqUrl = '/Login.html';
    }

    const resolvedPublicDir = path.resolve(PUBLIC_DIR);
    const filePath = path.resolve(resolvedPublicDir, '.' + reqUrl);
    const relPath = path.relative(resolvedPublicDir, filePath);

    // Proteção de segurança contra Directory Traversal e acesso a arquivos/pastas sensíveis
    if (relPath.startsWith('..') || path.isAbsolute(relPath)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('403 - Acesso Negado');
        return;
    }

    const normalizedRel = relPath.split(path.sep).join('/');
    const pathSegments = normalizedRel.split('/').filter(Boolean);
    const blockedTopDirs = ['api', 'scripts', 'node_modules'];
    const blockedRootFiles = [
        'servidor.js',
        'package.json',
        'package-lock.json',
        'push_subscriptions.json',
        'vercel.json'
    ];

    const hasDotSegment = pathSegments.some(seg => seg.startsWith('.'));
    const isBlockedDir = pathSegments.length > 0 && blockedTopDirs.includes(pathSegments[0].toLowerCase());
    const isBlockedRootFile = pathSegments.length === 1 && blockedRootFiles.includes(pathSegments[0].toLowerCase());

    if (hasDotSegment || isBlockedDir || isBlockedRootFile) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('403 - Acesso Negado');
        return;
    }

    fs.stat(filePath, (err, stats) => {
        if (err || !stats.isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`<h1>404 - Arquivo Não Encontrado</h1><p>O arquivo <code>${reqUrl}</code> não existe nesta pasta.</p>`);
            return;
        }

        const ext = path.extname(filePath).toLowerCase();
        let contentType = MIME_TYPES[ext] || 'application/octet-stream';
        if (reqUrl.endsWith('manifest.json')) {
            contentType = 'application/manifest+json; charset=utf-8';
        }

        res.writeHead(200, {
            'Content-Type': contentType,
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-cache'
        });

        fs.createReadStream(filePath).pipe(res);
    });
});

server.listen(PORT, () => {
    const url = `http://localhost:${PORT}/Login.html`;
    console.log(`====================================================`);
    console.log(`🚀 Servidor Web Local Rodando com Sucesso!`);
    console.log(`📍 URL Base: http://localhost:${PORT}`);
    console.log(`📄 Abrindo no navegador: ${url}`);
    console.log(`====================================================`);
    console.log(`💡 Dica: Para fechar o servidor, pressione Ctrl + C no terminal.`);

    // Abre o navegador padrão no Windows automaticamente
    exec(`start ${url}`);
});
