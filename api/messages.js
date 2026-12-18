const crypto = require('node:crypto');

const ROLE_PINS = {
  Mãe: String(process.env.PIN_MAE || '1620ae'),
  Filho: String(process.env.PIN_FILHO || '0503jp'),
};
const REDIS_KEY = 'chat:familia:messages';
const READ_KEY_PREFIX = 'chat:familia:read:';
const MAX_MESSAGES = 150;
const TTL_SECONDS = 60 * 60 * 72; // 72 horas
const MAX_TEXT_LENGTH = 2000;

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function redisPipeline(commands) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error('UPSTASH_REDIS_REST_URL ou UPSTASH_REDIS_REST_TOKEN não configurados.');
  }

  const res = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Erro no Upstash (${res.status}): ${body}`);
  }

  return res.json();
}

module.exports = async function handler(req, res) {
  const role = req.headers['x-chat-role'] || req.query?.role || req.body?.sender || '';
  const expectedPin = ROLE_PINS[role];
  const providedPin = req.headers['x-chat-pin'] || req.query?.pin || req.body?.pin || '';

  if (!expectedPin || !timingSafeMatch(String(providedPin).trim(), expectedPin)) {
    return res.status(401).json({ error: 'Senha incorreta.' });
  }

  try {
    if (req.method === 'GET') {
      if (req.query?.verify === '1') {
        return res.status(200).json({ ok: true });
      }

      const since = Number(req.query?.since || 0);
      const otherRole = role === 'Mãe' ? 'Filho' : 'Mãe';
      const commands = [
        ['LRANGE', REDIS_KEY, 0, -1],
        ['GET', `${READ_KEY_PREFIX}${otherRole}`],
      ];

      if (req.query?.seen === '1') {
        commands.push(['SET', `${READ_KEY_PREFIX}${role}`, String(Date.now()), 'EX', TTL_SECONDS]);
      }

      const results = await redisPipeline(commands);
      const rawList = results[0]?.result || [];
      const otherLastReadAt = Number(results[1]?.result || 0);

      const messages = rawList
        .map((item) => {
          try {
            return JSON.parse(item);
          } catch {
            return null;
          }
        })
        .filter((msg) => msg && msg.createdAt > since);

      return res.status(200).json({ messages, otherLastReadAt });
    }

    if (req.method === 'POST') {
      const { sender, text } = req.body || {};

      if (sender !== role) {
        return res.status(400).json({ error: 'Remetente inválido.' });
      }

      const cleanText = typeof text === 'string' ? text.trim() : '';
      if (!cleanText || cleanText.length > MAX_TEXT_LENGTH) {
        return res.status(400).json({ error: 'Mensagem inválida.' });
      }

      const message = {
        id: crypto.randomUUID(),
        sender,
        text: cleanText,
        createdAt: Date.now(),
      };

      await redisPipeline([
        ['RPUSH', REDIS_KEY, JSON.stringify(message)],
        ['LTRIM', REDIS_KEY, -MAX_MESSAGES, -1],
        ['EXPIRE', REDIS_KEY, TTL_SECONDS],
      ]);

      return res.status(201).json({ message });
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || 'Erro interno.' });
  }
};
