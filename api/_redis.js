const STATE_KEY = 'chat:familia:state';
const TTL_SECONDS = 60 * 60 * 72; // 72 horas
const MAX_AGE_MS = TTL_SECONDS * 1000;
const MAX_MESSAGES = 150;

async function redisCommand(command) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error('UPSTASH_REDIS_REST_URL ou UPSTASH_REDIS_REST_TOKEN não configurados.');
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Erro no Upstash (${res.status}): ${body}`);
  }

  const data = await res.json();
  return data.result;
}

async function getState() {
  const raw = await redisCommand(['GET', STATE_KEY]);
  if (!raw) {
    return { messages: [], read: { Mãe: 0, Filho: 0 } };
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      read: {
        Mãe: Number(parsed.read?.Mãe || 0),
        Filho: Number(parsed.read?.Filho || 0),
      },
    };
  } catch {
    return { messages: [], read: { Mãe: 0, Filho: 0 } };
  }
}

async function saveState(state) {
  await redisCommand(['SET', STATE_KEY, JSON.stringify(state), 'EX', TTL_SECONDS]);
}

function pruneMessages(messages, now = Date.now()) {
  const cutoff = now - MAX_AGE_MS;
  return messages
    .filter((m) => m && typeof m.createdAt === 'number' && m.createdAt >= cutoff)
    .slice(-MAX_MESSAGES);
}

module.exports = {
  STATE_KEY,
  MAX_AGE_MS,
  redisCommand,
  getState,
  saveState,
  pruneMessages,
};
