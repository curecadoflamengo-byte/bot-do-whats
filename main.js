const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');

let mainWindow;
let client;
let joining = false;
let sending = false;
let scheduledInterval = null;
let isWhatsappReady = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 720,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  initWhatsappClient();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

function initWhatsappClient() {
  client = new Client({
    authStrategy: new LocalAuth({ clientId: 'electron-app' }),
    puppeteer: { headless: false, args: ['--no-sandbox', '--disable-setuid-sandbox'] },
    takeoverOnConflict: true
  });

  client.on('ready', () => {
    console.log('WhatsApp client ready');
    isWhatsappReady = true;
    mainWindow.webContents.send('wa-ready');
  });

  client.on('auth_failure', msg => {
    console.error('AUTH FAILURE', msg);
    mainWindow.webContents.send('wa-auth-failure', String(msg));
  });

  client.on('qr', (qr) => {
    console.log('QR RECEIVED');
    mainWindow.webContents.send('wa-qr', qr);
  });

  client.on('disconnected', reason => {
    console.log('DISCONNECTED', reason);
    isWhatsappReady = false;
    mainWindow.webContents.send('wa-disconnected', String(reason));
  });

  client.initialize();
}

function extractInviteCode(link) {
  try {
    const idx = link.lastIndexOf('/');
    if (idx === -1) return link.trim();
    return link.slice(idx + 1).trim();
  } catch (e) {
    return link.trim();
  }
}

// ========================= IPC =============================

ipcMain.handle('join-groups', async (event, { links, delayMs }) => {
  if (!client || !isWhatsappReady) return { ok: false, error: 'WhatsApp não está pronto.' };

  if (joining) return { ok: false, error: 'Já em processo de entrada.' };
  joining = true;

  const results = [];

  for (let i = 0; i < links.length; i++) {
    const link = links[i].trim();
    if (!link) continue;

    const code = extractInviteCode(link);

    try {
      mainWindow.webContents.send('join-progress', { index: i + 1, total: links.length, link });
      console.log('Tentando entrar:', code);

      const chat = await client.acceptInvite(code);
      results.push({ link, ok: true, id: chat.id._serialized });

      await new Promise(res => setTimeout(res, 1500));
    } catch (err) {
      console.error('Erro ao entrar:', link, err.message);
      results.push({ link, ok: false, error: err.message });
    }

    const waitMs = delayMs || 3000;
    await new Promise(res => setTimeout(res, waitMs));
  }

  joining = false;
  return { ok: true, results };
});

ipcMain.handle('send-message-now', async (event, { chatIdOrName, message, image }) => {
  if (!client || !isWhatsappReady) return { ok: false, error: 'WhatsApp não está pronto.' };

  try {
    let chat;

    if (chatIdOrName.includes('@')) {
      chat = await client.getChatById(chatIdOrName);
    } else {
      const chats = await client.getChats();
      chat = chats.find(c => c.name && c.name.toLowerCase() === chatIdOrName.toLowerCase());
      if (!chat) chat = chats.find(c => c.name && c.name.toLowerCase().includes(chatIdOrName.toLowerCase()));
    }

    if (!chat) return { ok: false, error: 'Chat não encontrado.' };

    if (image) {
      const { data, mimetype, filename } = image;
      const buffer = Buffer.from(data);
      const media = new MessageMedia(mimetype, buffer.toString('base64'), filename);
      await chat.sendMessage(media, { caption: message });
    } else {
      await chat.sendMessage(message);
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('start-schedule', async (event, { targets, message, intervalMinutes, randomize, image }) => {
  if (!client || !isWhatsappReady) return { ok: false, error: 'WhatsApp ainda não está pronto.' };
  if (scheduledInterval) return { ok: false, error: 'Já há um envio agendado.' };

  const intervalMs = Math.max(1, Number(intervalMinutes)) * 60 * 1000;

  let chats;
  try {
    chats = await client.getChats();
  } catch (err) {
    return { ok: false, error: 'Falha ao carregar chats: ' + err.message };
  }

  const resolvedTargets = [];
  for (const t of targets) {
    let chat = null;
    if (t.includes('@')) {
      try { chat = await client.getChatById(t); } catch {}
    } else {
      chat = chats.find(c => c.name && c.name.toLowerCase() === t.toLowerCase()) ||
             chats.find(c => c.name && c.name.toLowerCase().includes(t.toLowerCase()));
    }
    if (chat) resolvedTargets.push(chat);
  }

  if (resolvedTargets.length === 0) return { ok: false, error: 'Nenhum alvo encontrado.' };

  sending = true;
  scheduledInterval = setInterval(async () => {
    for (const chat of resolvedTargets) {
      try {
        let msgToSend = message;
        if (randomize) msgToSend = `${message}\n\n[${Math.floor(Math.random() * 10000)}]`;

        if (image) {
          const { data, mimetype, filename } = image;
          const buffer = Buffer.from(data);
          const media = new MessageMedia(mimetype, buffer.toString('base64'), filename);
          await chat.sendMessage(media, { caption: msgToSend });
        } else {
          await chat.sendMessage(msgToSend);
        }

        mainWindow.webContents.send('send-log', { chat: chat.name || chat.id._serialized, ok: true });
      } catch (err) {
        mainWindow.webContents.send('send-log', {
          chat: chat.name || chat.id._serialized,
          ok: false,
          error: err.message
        });
      }
      await new Promise(res => setTimeout(res, 3000)); // Anti-ban
    }
  }, intervalMs);

  return { ok: true };
});

ipcMain.handle('stop-schedule', () => {
  if (scheduledInterval) clearInterval(scheduledInterval);
  scheduledInterval = null;
  sending = false;
  return { ok: true };
});