import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateText, IA_NAO_CONFIGURADA } from './ai-provider';

const CHAVES = ['GROQ_API_KEY', 'GROQ_KEY', 'NEXT_PUBLIC_GROQ_API_KEY', 'CEREBRAS_API_KEY', 'CEREBRAS_MODEL', 'GROQ_MODEL', 'GEMINI_API_KEY', 'NEXT_PUBLIC_GEMINI_API_KEY', 'ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'OPENAI_API_KEY', 'OLLAMA_BASE_URL'];
const salvas: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of CHAVES) { salvas[k] = process.env[k]; delete process.env[k]; }
});
afterEach(() => {
  for (const k of CHAVES) { if (salvas[k] === undefined) delete process.env[k]; else process.env[k] = salvas[k]; }
  vi.unstubAllGlobals();
});

const pergunta = { messages: [{ role: 'user' as const, content: 'Qual o saldo?' }] };

describe('generateText', () => {
  it('explica como configurar quando não há nenhuma chave', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const r = await generateText(pergunta);
    expect(r.text).toBeNull();
    expect(r.error).toBe(IA_NAO_CONFIGURADA);
    expect(fetch).not.toHaveBeenCalled();
  });

  describe('Limite por minuto da Groq', () => {
    it('lê o tempo de espera da mensagem ou do cabeçalho', async () => {
      const { segundosParaTentarDeNovo } = await import('./ai-provider');
      expect(segundosParaTentarDeNovo(null, 'Rate limit reached ... Please try again in 6.52s. Need more tokens?')).toBe(7);
      expect(segundosParaTentarDeNovo(null, 'Please try again in 850ms')).toBe(1);
      expect(segundosParaTentarDeNovo(null, 'Please try again in 1m12.5s')).toBe(73);
      expect(segundosParaTentarDeNovo('4', '')).toBe(4);
      expect(segundosParaTentarDeNovo(null, 'outro erro')).toBe(0);
    });

    it('espera e repete a mesma busca em vez de cair para um modelo sem busca', async () => {
      process.env.GROQ_API_KEY = 'gsk_teste_123456789012345';
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'Please try again in 0.1s' } }), { status: 429 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: 'com busca' } }] }), { status: 200 }));
      vi.stubGlobal('fetch', fetch);

      const r = await generateText({ ...pergunta, webSearch: true });

      expect(r).toMatchObject({ text: 'com busca', model: 'openai/gpt-oss-120b+busca' });
      expect(JSON.parse(fetch.mock.calls[1][1].body).tools).toEqual([{ type: 'browser_search' }]);
    });
  });

  describe('Groq + Cerebras', () => {
    const resposta = (status: number, corpo: any) => new Response(JSON.stringify(corpo), { status });

    it('usa a Cerebras quando todos os modelos da Groq estão no limite', async () => {
      process.env.GROQ_API_KEY = 'gsk_teste_123456789012345';
      process.env.CEREBRAS_API_KEY = 'csk-teste';
      const fetch = vi.fn(async (url: string) =>
        String(url).includes('groq.com')
          ? resposta(429, { error: { message: 'rate limit' } })
          : resposta(200, { choices: [{ message: { content: 'Resposta da Cerebras' } }] })
      );
      vi.stubGlobal('fetch', fetch);

      const r = await generateText(pergunta);

      expect(r).toMatchObject({ text: 'Resposta da Cerebras', provider: 'cerebras', model: 'gpt-oss-120b' });
      const chamadaCerebras = fetch.mock.calls.find(([u]) => String(u).includes('cerebras'));
      expect(chamadaCerebras?.[0]).toBe('https://api.cerebras.ai/v1/chat/completions');
    });

    it('descobre os modelos da conta quando o padrão não existe', async () => {
      process.env.CEREBRAS_API_KEY = 'csk-teste';
      const fetch = vi.fn(async (url: string, init?: any) => {
        if (String(url).endsWith('/v1/models')) return resposta(200, { data: [{ id: 'modelo-novo' }] });
        const model = JSON.parse(init.body).model;
        return model === 'modelo-novo'
          ? resposta(200, { choices: [{ message: { content: 'ok' } }] })
          : resposta(404, { message: 'model not found' });
      });
      vi.stubGlobal('fetch', fetch);

      const r = await generateText(pergunta);

      expect(r).toMatchObject({ text: 'ok', provider: 'cerebras', model: 'modelo-novo' });
    });

    it('pede busca na Groq e avisa o modelo sem internet para não inventar', async () => {
      process.env.GROQ_API_KEY = 'gsk_teste_123456789012345';
      process.env.CEREBRAS_API_KEY = 'csk-teste';
      const fetch = vi.fn(async (url: string) =>
        String(url).includes('groq.com')
          ? resposta(429, { error: { message: 'rate limit' } })
          : resposta(200, { choices: [{ message: { content: 'sem busca' } }] })
      );
      vi.stubGlobal('fetch', fetch);

      await generateText({ ...pergunta, system: 'Você é o Léo.', webSearch: true });

      const corpoGroq = JSON.parse((fetch.mock.calls[0] as any)[1].body);
      expect(corpoGroq.tools).toEqual([{ type: 'browser_search' }]);
      const corpoCerebras = JSON.parse((fetch.mock.calls.find(([u]) => String(u).includes('cerebras')) as any)[1].body);
      expect(corpoCerebras.messages[0].content).toContain('SEM acesso à internet');
      expect(corpoCerebras).not.toHaveProperty('tools');
    });
  });

  describe('Claude', () => {
    it('lê só os blocos de texto, ignorando o raciocínio que vem antes', async () => {
      const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        stop_reason: 'end_turn',
        content: [
          { type: 'thinking', thinking: '' },
          { type: 'text', text: 'Saldo de ' },
          { type: 'text', text: 'R$ 10,00.' },
        ],
      }), { status: 200 }));
      vi.stubGlobal('fetch', fetch);

      const r = await generateText({ ...pergunta, preferred: 'claude', configs: [{ claude_api_key: 'sk-ant-teste' }] });

      expect(r).toMatchObject({ text: 'Saldo de R$ 10,00.', provider: 'claude', model: 'claude-opus-5-5' });
    });

    it('usa um modelo atual, sem temperature e com espaço para o raciocínio', async () => {
      const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { status: 200 }));
      vi.stubGlobal('fetch', fetch);

      await generateText({ ...pergunta, maxTokens: 1500, preferred: 'claude', configs: [{ claude_api_key: 'sk-ant-teste' }] });

      const [url, init] = fetch.mock.calls[0];
      expect(url).toBe('https://api.anthropic.com/v1/messages');
      const corpo = JSON.parse(init.body);
      expect(corpo.model).toBe('claude-opus-5-5');
      expect(corpo).not.toHaveProperty('temperature');
      expect(corpo.max_tokens).toBeGreaterThanOrEqual(8000);
      expect(corpo.output_config).toEqual({ effort: 'low' });
    });

    it('cai para o modelo atual quando o configurado foi aposentado', async () => {
      const fetch = vi.fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'model not found' } }), { status: 404 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: 'text', text: 'oi' }] }), { status: 200 }));
      vi.stubGlobal('fetch', fetch);

      const r = await generateText({ ...pergunta, preferred: 'claude', configs: [{ claude_api_key: 'sk-ant-teste', ai_model: 'claude-3-5-haiku-latest' }] });

      expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe('claude-3-5-haiku-latest');
      expect(r).toMatchObject({ text: 'oi', model: 'claude-opus-5-5' });
    });

    it('informa quando a IA recusa responder', async () => {
      const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ stop_reason: 'refusal', content: [] }), { status: 200 }));
      vi.stubGlobal('fetch', fetch);

      const r = await generateText({ ...pergunta, preferred: 'claude', configs: [{ claude_api_key: 'sk-ant-teste' }] });

      expect(r.text).toBeNull();
      expect(r.error).toContain('recusou');
    });
  });
});
