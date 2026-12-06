import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Agent, request } from 'node:https';
import { rootCertificates } from 'node:tls';

const oauthUrl = 'https://ngw.devices.sberbank.ru:9443/api/v2/oauth';
const chatUrl = 'https://api.giga.chat/v1/chat/completions';
let agent;

function post(url, { headers, body, signal }) {
  agent ??= new Agent({
    ca: [
      ...rootCertificates,
      readFileSync(new URL('./certs/russian_trusted_root_ca_pem.crt', import.meta.url)),
      readFileSync(new URL('./certs/russian_trusted_sub_ca_pem.crt', import.meta.url)),
    ],
    keepAlive: true,
  });

  return new Promise((resolve, reject) => {
    const req = request(url, {
      agent, method: 'POST', signal,
      headers: { Accept: 'application/json', ...headers, 'Content-Length': Buffer.byteLength(body) },
    }, (res) => {
      res.setEncoding('utf8');
      let content = '';
      res.on('data', (chunk) => {
        content += chunk;
        if (content.length > 2_000_000) req.destroy(new Error('GIGACHAT_RESPONSE_TOO_LARGE'));
      });
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, body: content }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

export class GigaChatError extends Error {
  constructor(stage, status) {
    super('GigaChat ' + stage + ' HTTP ' + status);
    this.name = 'GigaChatError';
    this.stage = stage;
    this.status = status;
  }
}

export function createGigaChat({ credentials, scope, model }, send = post, now = Date.now) {
  let token = '';
  let expiresAt = 0;

  async function getToken(signal) {
    if (token && now() + 60_000 < expiresAt) return token;
    const response = await send(oauthUrl, {
      signal,
      headers: { Authorization: 'Basic ' + credentials, RqUID: randomUUID(), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ scope }).toString(),
    });
    if (response.status !== 200) throw new GigaChatError('auth', response.status);
    const { access_token, expires_at } = JSON.parse(response.body);
    if (typeof access_token !== 'string' || !access_token) throw new Error('GIGACHAT_INVALID_TOKEN');
    const expiry = Number(expires_at);
    const issuedUntil = expiry > 0 ? (expiry < 1e12 ? expiry * 1000 : expiry) : now() + 30 * 60_000;
    token = access_token;
    expiresAt = issuedUntil;
    return token;
  }

  return async ({ system, prompt, schema, modelOverride }) => {
    const signal = AbortSignal.timeout(70_000);
    const body = JSON.stringify({
      model: modelOverride ?? model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      response_format: { type: 'json_schema', schema, strict: true },
    });

    async function complete() {
      const accessToken = await getToken(signal);
      return send(chatUrl, {
        signal, body,
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      });
    }

    let response = await complete();
    if (response.status === 401) {
      token = '';
      expiresAt = 0;
      response = await complete();
    }
    if (response.status !== 200) throw new GigaChatError('chat', response.status);
    const content = JSON.parse(response.body)?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('GIGACHAT_INVALID_COMPLETION');
    return JSON.parse(content);
  };
}
