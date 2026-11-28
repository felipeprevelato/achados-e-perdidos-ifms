const express = require('express');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

if (!fs.existsSync('uploads')) {
    fs.mkdirSync('uploads');
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'uploads/'),
    filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
});
const upload = multer({ storage });

const db = new sqlite3.Database('./banco.db');

db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS usuarios (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT,
            email TEXT UNIQUE,
            senha TEXT
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS itens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            usuario_id INTEGER,
            nome TEXT,
            item TEXT,
            detalhes TEXT,
            imagem TEXT,
            lugar TEXT,
            contato TEXT
        )
    `);

    db.run(`ALTER TABLE itens ADD COLUMN usuario_id INTEGER`, () => {});
});

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('public'));
app.use('/uploads', express.static('uploads'));

function getUsuarioLogado(req) {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return null;
    const cookies = Object.fromEntries(cookieHeader.split('; ').map(c => c.split('=')));
    if (!cookies.usuario_nome || !cookies.usuario_id) return null;
    return {
        id: Number(cookies.usuario_id),
        nome: decodeURIComponent(cookies.usuario_nome)
    };
}

function hashSenha(senha) {
    return crypto.createHash('sha256').update(senha).digest('hex');
}

app.post('/registrar', (req, res) => {
    const { nome, email, senha } = req.body;
    const senhaHash = hashSenha(senha);

    db.run(
        `INSERT INTO usuarios (nome, email, senha) VALUES (?, ?, ?)`,
        [nome, email, senhaHash],
        function (err) {
            if (err) {
                return res.redirect('/?erro=email_existente');
            }
            res.cookie('usuario_id', String(this.lastID), { path: '/', httpOnly: false });
            res.cookie('usuario_nome', encodeURIComponent(nome), { path: '/', httpOnly: false });
            res.redirect('/?aba=mural');
        }
    );
});

app.post('/entrar', (req, res) => {
    const { email, senha } = req.body;
    const senhaHash = hashSenha(senha);

    db.get(
        `SELECT * FROM usuarios WHERE email = ? AND senha = ?`,
        [email, senhaHash],
        (err, user) => {
            if (err || !user) {
                return res.redirect('/?erro=invalidos');
            }
            res.cookie('usuario_id', String(user.id), { path: '/', httpOnly: false });
            res.cookie('usuario_nome', encodeURIComponent(user.nome), { path: '/', httpOnly: false });
            res.redirect('/?aba=mural');
        }
    );
});

app.get('/sair', (req, res) => {
    res.clearCookie('usuario_id', { path: '/' });
    res.clearCookie('usuario_nome', { path: '/' });
    res.redirect('/');
});

app.get('/me', (req, res) => {
    const usuario = getUsuarioLogado(req);
    res.json({
        logado: !!usuario,
        id: usuario ? usuario.id : null,
        nome: usuario ? usuario.nome : null
    });
});

app.post('/cadastrar', upload.single('imagem'), (req, res) => {
    const usuario = getUsuarioLogado(req);
    if (!usuario) {
        return res.redirect('/?erro=precisa_logar');
    }

    const { nome, item, detalhes, lugar, contato } = req.body;
    const caminhoImagem = req.file ? `/uploads/${req.file.filename}` : '';

    const sql = `INSERT INTO itens (usuario_id, nome, item, detalhes, imagem, lugar, contato) VALUES (?, ?, ?, ?, ?, ?, ?)`;

    db.run(sql, [usuario.id, nome, item, detalhes, caminhoImagem, lugar, contato], function (err) {
        if (err) {
            return res.send("Erro ao salvar: " + err.message);
        }
        res.redirect('/?aba=mural');
    });
});

app.get('/itens', (req, res) => {
    db.all("SELECT * FROM itens ORDER BY id DESC", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

function processarExclusao(req, res) {
    const usuario = getUsuarioLogado(req);
    if (!usuario) {
        return res.status(401).json({ erro: 'Você precisa sair e entrar novamente na sua conta para excluir.' });
    }

    const itemId = req.params.id;

    db.get(`SELECT * FROM itens WHERE id = ?`, [itemId], (err, item) => {
        if (err || !item) {
            return res.status(404).json({ erro: 'Item não encontrado.' });
        }

        if (Number(item.usuario_id) !== Number(usuario.id)) {
            return res.status(403).json({ erro: 'Você só pode excluir itens cadastrados pela sua conta.' });
        }

        db.run(`DELETE FROM itens WHERE id = ? AND usuario_id = ?`, [itemId, usuario.id], function (delErr) {
            if (delErr) {
                return res.status(500).json({ erro: delErr.message });
            }

            if (item.imagem) {
                const caminhoArquivo = path.join(__dirname, item.imagem);
                if (fs.existsSync(caminhoArquivo)) {
                    fs.unlinkSync(caminhoArquivo);
                }
            }

            res.json({ sucesso: true });
        });
    });
}

app.post('/excluir/:id', processarExclusao);
app.delete('/itens/:id', processarExclusao);

app.listen(PORT, () => {
    console.log(`Servidor rodando! Acesse: http://localhost:${PORT}`);
});
