// server/server.js

const express = require('express');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3001;

const dbPath = path.join(__dirname, 'db.json');

app.use(cors());
app.use(express.json());

const readDb = async () => {
  try {
    const data = await fs.readFile(dbPath, 'utf8');
    const db = JSON.parse(data);
    if (!db.sessions) db.sessions = {};
    if (!db.userSessions) db.userSessions = {};
    return db;
  } catch (error) {
    console.log('Файл базы данных не найден. Создаём новый.');
    const initialData = { users: [], messages: [], sessions: {}, userSessions: {} };
    await writeDb(initialData);
    return initialData;
  }
};

const writeDb = async (data) => {
  await fs.writeFile(dbPath, JSON.stringify(data, null, 2), 'utf8');
};

const generateToken = () => crypto.randomBytes(32).toString('hex');

// --- Маршруты для аутентификации ---

app.post('/api/register', async (req, res) => {
  const { username, password } = req.body;
  const db = await readDb();
  if (db.users.find(user => user.username === username)) {
    return res.status(400).json({ error: 'Пользователь с таким именем уже существует.' });
  }
  const newUser = {
    id: Date.now().toString(),
    username,
    password
  };
  db.users.push(newUser);
  await writeDb(db);
  res.status(201).json({ message: 'Пользователь успешно зарегистрирован.' });
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  const db = await readDb();
  const user = db.users.find(u => u.username === username && u.password === password);

  if (user) {
    const token = generateToken();
    db.sessions[token] = user.id;
    if (!db.userSessions[user.id]) {
      db.userSessions[user.id] = [];
    }
    db.userSessions[user.id].push(token);
    await writeDb(db);
    res.json({ message: 'Вход успешен.', token, user });
  } else {
    res.status(400).json({ error: 'Неверное имя пользователя или пароль.' });
  }
});

app.get('/api/user', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Токен не предоставлен.' });
  }

  const db = await readDb();
  const userId = db.sessions[token];
  if (!userId) {
    return res.status(401).json({ error: 'Неверный токен.' });
  }

  const user = db.users.find(u => u.id === userId);
  if (user) {
    res.json(user);
  } else {
    res.status(401).json({ error: 'Пользователь не найден.' });
  }
});

app.post('/api/logout', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (token) {
    const db = await readDb();
    const userId = db.sessions[token];
    if (userId) {
      delete db.sessions[token];
      if (db.userSessions[userId]) {
        db.userSessions[userId] = db.userSessions[userId].filter(t => t !== token);
      }
      await writeDb(db);
    }
  }
  res.json({ message: 'Выход успешен.' });
});

// --- Маршруты для чата ---

app.get('/api/users', async (req, res) => {
  try {
    const db = await readDb();
    const users = db.users.map(u => ({ id: u.id, username: u.username }));
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: 'Не удалось получить список пользователей.' });
  }
});

app.get('/api/messages', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  const db = await readDb();
  if (!db.sessions[token]) {
    return res.status(401).json({ error: 'Необходимо войти в систему.' });
  }
  res.json(db.messages);
});

app.post('/api/messages', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  const db = await readDb();
  const userId = db.sessions[token];
  const user = db.users.find(u => u.id === userId);

  if (!user) {
    return res.status(401).json({ error: 'Необходимо войти в систему.' });
  }
  
  const { text, recipient, type = 'text', content } = req.body;
  
  if (!recipient || (!text && !content)) {
    return res.status(400).json({ error: 'Текст сообщения, контент или получатель не могут быть пустыми.' });
  }

  const newMessage = {
    id: Date.now().toString(),
    text,
    content,
    type,
    sender: user.username,
    recipient,
    timestamp: new Date().toISOString()
  };
  db.messages.push(newMessage);
  await writeDb(db);
  res.status(201).json(newMessage);
});

app.listen(PORT, () => {
  console.log(`Сервер запущен на http://localhost:${PORT}`);
});