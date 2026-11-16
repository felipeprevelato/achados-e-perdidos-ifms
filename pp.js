const express = require('express');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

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
        CREATE TABLE IF NOT EXISTS itens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT,
            item TEXT,
            detalhes TEXT,
            imagem TEXT,
            lugar TEXT,
            contato TEXT
        )
    `);
});

app.use(express.static('public'));
app.use('/uploads', express.static('uploads'));


app.post('/cadastrar', upload.single('imagem'), (req, res) => {
    const { nome, item, detalhes, lugar, contato } = req.body;
    const caminhoImagem = req.file ? `/uploads/${req.file.filename}` : '';

    const sql = `INSERT INTO itens (nome, item, detalhes, imagem, lugar, contato) VALUES (?, ?, ?, ?, ?, ?)`;
    
    db.run(sql, [nome, item, detalhes, caminhoImagem, lugar, contato], function(err) {
        if (err) {
            return res.send("Erro ao salvar: " + err.message);
        }
        res.redirect('/');
    });
});

// Envia os itens salvos para o HTML exibir
app.get('/itens', (req, res) => {
    db.all("SELECT * FROM itens ORDER BY id DESC", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.listen(PORT, () => {
    console.log(`Servidor rodando! Acesse: http://localhost:${PORT}`);
});