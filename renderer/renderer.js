const btnJoin = document.getElementById('btnJoin');
const linksEl = document.getElementById('links');
const delayEl = document.getElementById('delay');
const joinStatus = document.getElementById('joinStatus');
const logEl = document.getElementById('log');

const btnStart = document.getElementById('btnStart');
const btnStop = document.getElementById('btnStop');
const btnSendNow = document.getElementById('btnSendNow'); // NOVO
const targetsEl = document.getElementById('targets');
const msgEl = document.getElementById('message');
const intervalEl = document.getElementById('interval');
const randomizeEl = document.getElementById('randomize');

const imageInput = document.getElementById('imageInput');
const imagePreview = document.getElementById('imagePreview');
const previewImg = document.getElementById('previewImg');
const removeImage = document.getElementById('removeImage');

let selectedImageFile = null;

function log(msg) {
  const line = document.createElement('div');
  line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}

// === IMAGEM ===
imageInput.addEventListener('change', () => {
  const file = imageInput.files[0];
  if (!file) return;
  selectedImageFile = file;
  const reader = new FileReader();
  reader.onload = e => {
    previewImg.src = e.target.result;
    imagePreview.style.display = 'block';
  };
  reader.readAsDataURL(file);
});

removeImage.addEventListener('click', () => {
  imageInput.value = '';
  selectedImageFile = null;
  imagePreview.style.display = 'none';
});

// === JOIN GROUPS ===
btnJoin.addEventListener('click', async () => {
  const raw = linksEl.value.split('\n').map(l => l.trim()).filter(Boolean);
  if (raw.length === 0) { alert('Cole pelo menos um link'); return; }
  btnJoin.disabled = true;
  joinStatus.textContent = 'Iniciando...';
  log(`Iniciando entrada em ${raw.length} grupos`);
  const res = await window.electronAPI.joinGroups({ links: raw, delayMs: Number(delayEl.value) || 3000 });
  if (res && res.ok) {
    joinStatus.textContent = 'Concluído';
    log(`Resultado: ${res.results.length} tentativas`);
    res.results.forEach(r => {
      if (r.ok) log(`Entrou: ${r.link} -> ${r.id}`);
      else log(`Falha: ${r.link} -> ${r.error}`);
    });
  } else {
    joinStatus.textContent = 'Erro';
    log(`Erro: ${res?.error || 'Desconhecido'}`);
  }
  btnJoin.disabled = false;
});

// === ENVIO IMEDIATO ===
btnSendNow.addEventListener('click', async () => {
  const target = prompt('Digite o nome do grupo ou chatId:');
  if (!target) return;
  const message = msgEl.value.trim();
  if (!message) { alert('Escreva uma mensagem'); return; }

  btnSendNow.disabled = true;
  log(`Enviando agora para: ${target}`);

  const payload = { chatIdOrName: target, message };
  if (selectedImageFile) {
    const arrayBuffer = await selectedImageFile.arrayBuffer();
    payload.image = {
      data: Array.from(new Uint8Array(arrayBuffer)),
      mimetype: selectedImageFile.type,
      filename: selectedImageFile.name
    };
  }

  const res = await window.electronAPI.sendMessageNow(payload);
  if (res.ok) log(`Enviado com sucesso para ${target}`);
  else log(`Falha ao enviar para ${target}: ${res.error}`);
  btnSendNow.disabled = false;
});

// === ENVIO PROGRAMADO ===
btnStart.addEventListener('click', async () => {
  const targets = targetsEl.value.split('\n').map(t => t.trim()).filter(Boolean);
  const message = msgEl.value.trim();
  const interval = Number(intervalEl.value) || 60;
  const randomize = randomizeEl.checked;

  if (targets.length === 0 || message.length === 0) {
    alert('Preencha alvos e mensagem');
    return;
  }

  btnStart.disabled = true;

  const payload = { targets, message, intervalMinutes: interval, randomize };
  if (selectedImageFile) {
    const arrayBuffer = await selectedImageFile.arrayBuffer();
    payload.image = {
      data: Array.from(new Uint8Array(arrayBuffer)),
      mimetype: selectedImageFile.type,
      filename: selectedImageFile.name
    };
  }

  const res = await window.electronAPI.startSchedule(payload);
  if (res && res.ok) {
    log(`Agendado: a cada ${interval} min para ${targets.length} alvos${selectedImageFile ? ' (com imagem)' : ''}`);
  } else {
    log(`Erro ao agendar: ${res?.error}`);
    btnStart.disabled = false;
  }
});

btnStop.addEventListener('click', async () => {
  const res = await window.electronAPI.stopSchedule();
  if (res && res.ok) {
    log('Envio programado parado.');
    btnStart.disabled = false;
  } else {
    log('Erro ao parar.');
  }
});

// === EVENTOS DO MAIN ===
window.electronAPI.onQR((qr) => {
  log('QR recebido! Escaneie no WhatsApp.');
  // Opcional: mostrar como imagem com qrcode.js
});

window.electronAPI.onReady(() => log('WhatsApp conectado!'));

window.electronAPI.onJoinProgress((data) => {
  log(`Entrando (${data.index}/${data.total}): ${data.link}`);
});

window.electronAPI.onSendLog((d) => {
  if (d.ok) log(`Enviado para ${d.chat}`);
  else log(`Falha em ${d.chat}: ${d.error}`);
});

window.electronAPI.onAuthFailure((msg) => {
  log(`Falha na autenticação: ${msg}`);
  alert('Falha no login. Reinicie o app.');
});

window.electronAPI.onDisconnected((reason) => {
  log(`Desconectado: ${reason}`);
  alert('Sessão encerrada. Reinicie o app.');
});