import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, 'public');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
const maxMessageChars = Number(process.env.MAX_MESSAGE_CHARS || 12000);

const modelList = (value, fallback) => (value || fallback).split(',').map((v) => v.trim()).filter(Boolean);
const providers = {
  cloud: {
    baseUrl: (process.env.CLOUD_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    apiKey: process.env.CLOUD_API_KEY || '',
    models: modelList(process.env.CLOUD_MODELS, 'gpt-4o-mini'),
  },
  local: {
    baseUrl: (process.env.LOCAL_BASE_URL || 'http://127.0.0.1:11434/v1').replace(/\/+$/, ''),
    apiKey: process.env.LOCAL_API_KEY || '',
    models: modelList(process.env.LOCAL_MODELS, 'llama3.2'),
  },
};

const mimeTypes = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error('Размер запроса превышает 1 МБ');
  }
  try { return JSON.parse(body); } catch { throw new Error('Некорректный JSON'); }
}

async function chat(req, res) {
  let payload;
  try { payload = await readJson(req); } catch (error) { return json(res, 400, { error: error.message }); }

  const { provider, model, messages } = payload || {};
  if (!Object.hasOwn(providers, provider)) return json(res, 400, { error: 'Выберите облачный или локальный провайдер' });
  const config = providers[provider];
  if (!config.models.includes(model)) return json(res, 400, { error: 'Модель не разрешена настройками сервера' });
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 100) return json(res, 400, { error: 'Передайте от 1 до 100 сообщений' });

  const safeMessages = [];
  for (const message of messages) {
    if (!message || !['user', 'assistant'].includes(message.role) || typeof message.content !== 'string' || !message.content.trim()) {
      return json(res, 400, { error: 'Сообщения должны иметь роль user или assistant и непустой текст' });
    }
    if (message.content.length > maxMessageChars) return json(res, 400, { error: `Сообщение превышает лимит ${maxMessageChars} символов` });
    safeMessages.push({ role: message.role, content: message.content });
  }
  if (provider === 'cloud' && !config.apiKey) return json(res, 503, { error: 'На сервере не настроен CLOUD_API_KEY' });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    const upstream = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}) },
      body: JSON.stringify({ model, messages: safeMessages, stream: false }),
      signal: controller.signal,
    });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return json(res, 502, { error: result?.error?.message || result?.message || `API вернул HTTP ${upstream.status}` });
    const content = result?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return json(res, 502, { error: 'Неизвестный формат ответа модели' });
    return json(res, 200, { content, model, provider });
  } catch (error) {
    return json(res, 502, { error: error.name === 'AbortError' ? 'Истекло время ожидания ответа' : 'Не удалось подключиться к серверу модели' });
  } finally { clearTimeout(timeout); }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/api/config') {
    return json(res, 200, { providers: { cloud: { models: providers.cloud.models }, local: { models: providers.local.models } } });
  }
  if (req.method === 'POST' && req.url === '/api/chat') return chat(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Метод не поддерживается' });

  const pathname = new URL(req.url, 'http://localhost').pathname;
  const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const filePath = path.resolve(publicDir, relative);
  if (!filePath.startsWith(`${publicDir}${path.sep}`) && filePath !== path.join(publicDir, 'index.html')) return json(res, 403, { error: 'Доступ запрещён' });

  try {
    const content = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch { json(res, 404, { error: 'Страница не найдена' }); }
});

server.listen(port, host, () => console.log(`AI chat: http://${host}:${port}`));
