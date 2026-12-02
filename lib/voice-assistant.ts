export interface AssistantPersona {
  id: string;
  name: string;
  role: string;
  gender: 'male' | 'female';
  voiceId: string;
  avatarColor: string;
  replyAudioOnAudio: boolean;
  alwaysReplyAudio: boolean;
  customPrompt?: string;
}

export const DEFAULT_ASSISTANTS: AssistantPersona[] = [
  {
    id: 'leo',
    name: 'Léo',
    role: 'Atendente Comercial & Triagem 360º (Privilege Contabilidade)',
    gender: 'male',
    voiceId: 'onyx',
    avatarColor: '#600000',
    replyAudioOnAudio: true,
    alwaysReplyAudio: false,
  },
  {
    id: 'clara',
    name: 'Clara',
    role: 'Assistente Executiva de Voz & Relacionamento (Responde Áudios)',
    gender: 'female',
    voiceId: 'nova',
    avatarColor: '#0f766e',
    replyAudioOnAudio: true,
    alwaysReplyAudio: false,
  },
];

/**
 * Limpa formatação Markdown, URLs, símbolos e abreviações para que o áudio soe como uma fala brasileira natural no WhatsApp.
 */
export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/\*+/g, '')
    .replace(/_+/g, '')
    .replace(/`+/g, '')
    .replace(/https?:\/\/\S+/gi, 'o link que enviei aqui na conversa')
    .replace(/[1-9]️⃣/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2700}-\u{27BF}]/gu, '')
    // Converte R$ 1.250,50 ou R$ 10,00 em fala natural ("1250 reais e 50 centavos" / "10 reais")
    .replace(/R\$\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?/gi, (_m, reaisRaw, cents) => {
      const reais = String(reaisRaw || '0').replace(/\./g, '');
      const numReais = Number(reais);
      const unidade = numReais === 1 ? 'real' : 'reais';
      if (cents && cents !== '00') {
        const numCents = Number(cents);
        return `${reais} ${unidade} e ${numCents} ${numCents === 1 ? 'centavo' : 'centavos'}`;
      }
      return `${reais} ${unidade}`;
    })
    .replace(/\bNFS-?e\b/gi, 'nota fiscal de serviço')
    .replace(/\bIRPF\b/g, 'imposto de renda')
    .replace(/\bPIX\b/g, 'Pix')
    .replace(/\/m[eê]s\b/gi, ' por mês')
    .replace(/\/ano\b/gi, ' por ano')
    .replace(/(\d+)\s*%/g, '$1 por cento')
    // Previsão do tempo: "22 °C" → "22 graus", "15 km/h" → "15 quilômetros por hora"
    .replace(/(\d)\s*°\s*C\b/g, '$1 graus')
    .replace(/(\d)\s*°/g, '$1 graus')
    .replace(/(\d)\s*km\/h\b/gi, '$1 quilômetros por hora')
    // Transforma quebras de linha e bullets em pausas naturais de fala
    .replace(/\r?\n\s*[•\-–—]\s*/g, '. ')
    .replace(/\r?\n+/g, '. ')
    .replace(/[•·|]+/g, ', ')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+([.,!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Transcreve o áudio enviado pelo cliente no WhatsApp usando Groq Whisper, Gemini Multimodal ou OpenAI Whisper.
 */
export async function transcribeWhatsAppAudio(params: {
  mediaUrl: string;
  groqKey?: string;
  geminiKey?: string;
  openaiKey?: string;
}): Promise<string | null> {
  const { mediaUrl } = params;
  const chavesUnicas = (lista: Array<string | undefined | null>, minLen: number) =>
    Array.from(
      new Set(
        lista
          .map((k) => (k || '').trim().replace(/^["']+|["']+$/g, '').trim())
          .filter((k) => k.length > minLen)
      )
    );

  const groqKeys = chavesUnicas(
    [params.groqKey, process.env.GROQ_API_KEY, process.env.GROQ_KEY, process.env.NEXT_PUBLIC_GROQ_API_KEY],
    15
  );
  const geminiKeys = chavesUnicas(
    [
      params.geminiKey,
      process.env.GEMINI_API_KEY,
      process.env.GOOGLE_AI_API_KEY,
      process.env.NEXT_PUBLIC_GEMINI_API_KEY,
    ],
    25
  );
  const openaiKeys = chavesUnicas([params.openaiKey, process.env.OPENAI_API_KEY], 20);

  if (!mediaUrl || !mediaUrl.includes('base64,')) return null;

  const [header, base64DataRaw] = mediaUrl.split('base64,');
  const base64Data = (base64DataRaw || '').trim();
  if (!base64Data) return null;

  const mimeMatch = header.match(/^data:([^;]+)/i);
  const mimeType = mimeMatch ? mimeMatch[1].split(';')[0].trim().toLowerCase() : 'audio/ogg';
  const ext =
    mimeType.includes('mp4') || mimeType.includes('m4a') || mimeType.includes('aac')
      ? 'm4a'
      : mimeType.includes('mpeg') || mimeType.includes('mp3')
      ? 'mp3'
      : mimeType.includes('wav')
      ? 'wav'
      : mimeType.includes('webm')
      ? 'webm'
      : 'ogg';

  // 0. Tenta transcrever via Groq Whisper (testa chave do banco e fallback de ambiente; trata HTTP 429)
  if (groqKeys.length > 0) {
    const audioBuffer = Buffer.from(base64Data, 'base64');
    for (const groqKey of groqKeys) {
      for (const model of ['whisper-large-v3-turbo', 'whisper-large-v3']) {
        try {
          const form = new FormData();
          form.append('file', new Blob([audioBuffer], { type: mimeType }), `audio.${ext}`);
          form.append('model', model);
          form.append('language', 'pt');
          form.append('response_format', 'json');

          const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${groqKey}` },
            body: form,
            signal: AbortSignal.timeout(25000),
          });
          if (res.ok) {
            const json = await res.json().catch(() => null);
            const transcript = typeof json?.text === 'string' ? json.text.trim() : '';
            if (transcript) return transcript;
          } else {
            const errTxt = await res.text().catch(() => '');
            console.warn(`[VoiceAssistant] Groq ${model} HTTP ${res.status}:`, errTxt.slice(0, 200));
            if (res.status === 401 || res.status === 403) break; // tenta próxima chave Groq
            if (res.status === 429) await new Promise((r) => setTimeout(r, 1500));
          }
        } catch (err) {
          console.warn(`[VoiceAssistant] Falha na transcrição Groq (${model}):`, err);
        }
      }
    }
  }

  // 1. Tenta transcrever via Google Gemini (2.5-flash sem thinking para ser ultra-rápido + fallback 2.0-flash)
  if (geminiKeys.length > 0) {
    const geminiMime = mimeType === 'audio/opus' ? 'audio/ogg' : mimeType;
    const modelosGemini = [
      { model: 'gemini-2.5-flash', disableThinking: true },
      { model: 'gemini-2.0-flash', disableThinking: false },
    ];
    for (const geminiKey of geminiKeys) {
      for (const cfg of modelosGemini) {
        try {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent?key=${geminiKey}`;
          const bodyObj: any = {
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    inlineData: {
                      mimeType: geminiMime,
                      data: base64Data,
                    },
                  },
                  {
                    text: 'Transcreva exatamente o que o cliente falou neste áudio em português do Brasil. Retorne apenas a transcrição limpa, sem aspas e sem comentários adicionais.',
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
              ...(cfg.disableThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
            },
          };

          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyObj),
            signal: AbortSignal.timeout(25000),
          });

          if (res.ok) {
            const json = await res.json();
            const transcript = json.candidates?.[0]?.content?.parts?.[0]?.text;
            if (transcript && transcript.trim()) {
              return transcript.trim();
            }
          } else {
            const errTxt = await res.text().catch(() => '');
            console.warn(`[VoiceAssistant] Gemini ${cfg.model} HTTP ${res.status}:`, errTxt.slice(0, 200));
            if (res.status === 400 || res.status === 401 || res.status === 403) break; // chave inválida, tenta próxima
          }
        } catch (err) {
          console.warn(`[VoiceAssistant] Aviso na transcrição Gemini (${cfg.model}):`, err);
        }
      }
    }
  }

  // 2. Tenta transcrever via OpenAI Whisper se houver chave OpenAI configurada
  for (const openaiKey of openaiKeys) {
    try {
      const audioBuffer = Buffer.from(base64Data, 'base64');
      const formData = new FormData();
      const blob = new Blob([audioBuffer], { type: mimeType });
      formData.append('file', blob, `audio.${ext}`);
      formData.append('model', 'whisper-1');
      formData.append('language', 'pt');

      const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openaiKey}`,
        },
        body: formData,
        signal: AbortSignal.timeout(25000),
      });

      if (res.ok) {
        const json = await res.json();
        if (json.text && json.text.trim()) {
          return json.text.trim();
        }
      } else {
        const errTxt = await res.text().catch(() => '');
        console.warn(`[VoiceAssistant] OpenAI Whisper HTTP ${res.status}:`, errTxt.slice(0, 200));
      }
    } catch (err) {
      console.warn('[VoiceAssistant] Aviso na transcrição OpenAI Whisper:', err);
    }
  }

  return null;
}

const OPENAI_MALE_VOICES = new Set(['onyx', 'echo', 'ash', 'fable']);
const OPENAI_FEMALE_VOICES = new Set(['nova', 'shimmer', 'alloy', 'coral', 'sage']);
const GEMINI_MALE_VOICES = new Set(['Charon', 'Orus', 'Fenrir', 'Puck', 'Umbriel', 'Algenib', 'Iapetus']);
const GEMINI_FEMALE_VOICES = new Set(['Kore', 'Aoede', 'Leda', 'Zephyr']);

/**
 * Garante que o gênero efetivo respeite o assistente (ex.: Léo sempre masculino)
 */
export function resolveEffectiveGender(params: {
  gender?: 'male' | 'female';
  assistantId?: string;
  assistantName?: string;
}): 'male' | 'female' {
  const idLower = (params.assistantId || '').trim().toLowerCase();
  const nameNorm = (params.assistantName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  if (idLower === 'leo' || nameNorm === 'leo' || nameNorm.startsWith('leo ')) {
    return 'male';
  }
  if (idLower === 'clara' || nameNorm === 'clara' || nameNorm.startsWith('clara ')) {
    return 'female';
  }
  return params.gender === 'female' ? 'female' : 'male';
}

function resolveOpenAIVoice(gender: 'male' | 'female', voiceId?: string): string {
  const v = (voiceId || '').trim().toLowerCase();
  if (gender === 'male') {
    // "ash" é muito mais calorosa e natural em português que "onyx"
    if (v === 'onyx' || !OPENAI_MALE_VOICES.has(v)) return 'ash';
    return v;
  }
  if (v === 'nova' || !OPENAI_FEMALE_VOICES.has(v)) return 'coral';
  return v;
}

function resolveGeminiVoice(gender: 'male' | 'female', voiceId?: string): string {
  const v = (voiceId || '').trim();
  if (gender === 'male') {
    // "Puck" tem entonação conversacional e natural em PT-BR (menos robótica que Charon)
    return GEMINI_MALE_VOICES.has(v) ? v : 'Puck';
  }
  return GEMINI_FEMALE_VOICES.has(v) ? v : 'Aoede';
}

async function encodePcm16ToMp3Buffer(pcmBuffer: Buffer, sampleRate = 24000): Promise<Buffer> {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const sampleCount = Math.floor(pcmBuffer.byteLength / 2);
  const samples = new Int16Array(pcmBuffer.buffer, pcmBuffer.byteOffset, sampleCount);
  const encoder = new Mp3Encoder(1, sampleRate, 128);
  const mp3Chunks: Buffer[] = [];
  const blockSize = 1152;

  for (let i = 0; i < samples.length; i += blockSize) {
    const slice = samples.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      mp3Chunks.push(Buffer.from(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(Buffer.from(flushed));
  }

  return Buffer.concat(mp3Chunks);
}

/** Nomes aceitos para a chave da ElevenLabs (o painel do Railway costuma receber variações). */
export const NOMES_CHAVE_ELEVENLABS = [
  'ELEVENLABS_API_KEY',
  'ELEVEN_LABS_API_KEY',
  'ELEVENLABS_KEY',
  'ELEVEN_API_KEY',
  'ELEVENLABS_TOKEN',
  'XI_API_KEY',
];

/** Chave da ElevenLabs (sem aspas/espaços) e o nome da variável onde ela foi achada. */
export function chaveElevenLabsComOrigem(): { chave: string; variavel: string } {
  for (const nome of NOMES_CHAVE_ELEVENLABS) {
    const v = String(process.env[nome] || '').trim().replace(/^["']+|["']+$/g, '').trim();
    if (v.length > 20) return { chave: v, variavel: nome };
  }
  return { chave: '', variavel: '' };
}

export function chaveElevenLabs(): string {
  return chaveElevenLabsComOrigem().chave;
}

/** Voz escolhida por gênero (cache do processo), para não consultar a lista a cada áudio. */
const vozElevenLabsCache = new Map<string, string | null>();

/**
 * Procura na conta ElevenLabs (vozes próprias e as adicionadas da biblioteca) uma voz do gênero
 * pedido com sotaque/idioma brasileiro. As vozes padrão da ElevenLabs são americanas e falam
 * português com sotaque. Retorna null se a conta não tiver nenhuma brasileira.
 */
async function escolherVozBrasileiraElevenLabs(key: string, genero: 'male' | 'female'): Promise<string | null> {
  if (vozElevenLabsCache.has(genero)) return vozElevenLabsCache.get(genero) || null;
  try {
    const res = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': key },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const vozes: any[] = Array.isArray(data?.voices) ? data.voices : [];
    const texto = (v: any) =>
      `${v?.name || ''} ${JSON.stringify(v?.labels || {})} ${v?.description || ''} ${JSON.stringify(v?.verified_languages || [])}`.toLowerCase();
    const ehBrasileira = (v: any) => /brazil|brasil|pt-br|portugu[eê]s|portuguese/.test(texto(v));
    const ehDoGenero = (v: any) => String(v?.labels?.gender || '').toLowerCase() === genero;
    const escolhida = vozes.find((v) => ehBrasileira(v) && ehDoGenero(v));
    const id = escolhida?.voice_id ? String(escolhida.voice_id) : null;
    vozElevenLabsCache.set(genero, id);
    if (id) console.log(`[VoiceAssistant] ElevenLabs: usando a voz brasileira "${escolhida.name}" (${genero}).`);
    return id;
  } catch {
    return null;
  }
}

/**
 * Converte a resposta do assistente (Léo ou Clara) em áudio falado natural pronto para WhatsApp.
 * Ordem de prioridade (mais humano primeiro):
 * 0. ElevenLabs (se ELEVENLABS_API_KEY estiver configurada)
 * 1. OpenAI gpt-4o-mini-tts (expressivo PT-BR com instruções de voz natural) -> fallback tts-1-hd
 * 2. Google Gemini 2.5 Flash Preview TTS (128kbps MP3, direção conversacional de WhatsApp)
 * 3. Fallback Google PT-BR (somente se nenhuma chave estiver disponível)
 */
export async function synthesizeVoiceReplyPtBr(params: {
  text: string;
  gender?: 'male' | 'female';
  voiceId?: string;
  assistantId?: string;
  assistantName?: string;
  openaiKey?: string;
  geminiKey?: string;
}): Promise<{ audioDataUrl: string; mimeType: string } | null> {
  const spokenText = cleanTextForSpeech(params.text);
  if (!spokenText) return null;

  const effectiveGender = resolveEffectiveGender({
    gender: params.gender,
    assistantId: params.assistantId,
    assistantName: params.assistantName,
  });

  const cleanEnv = (v: string | undefined | null) => (v || '').trim().replace(/^["']+|["']+$/g, '').trim();
  const elevenKey = chaveElevenLabs();
  const openaiKey = cleanEnv(params.openaiKey || process.env.OPENAI_API_KEY);
  const geminiKey = cleanEnv(
    params.geminiKey ||
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_AI_API_KEY ||
      process.env.NEXT_PUBLIC_GEMINI_API_KEY
  );

  // 0. ElevenLabs (ultra-realista, opcional via ELEVENLABS_API_KEY)
  if (elevenKey && elevenKey.length > 15) {
    try {
      const envVoice = cleanEnv(
        effectiveGender === 'female' ? process.env.ELEVENLABS_FEMALE_VOICE_ID : process.env.ELEVENLABS_MALE_VOICE_ID
      );
      const elevenVoice =
        envVoice ||
        (effectiveGender === 'male'
          ? 'CstacWqMhJQlnfLPxRG4'
          : (await escolherVozBrasileiraElevenLabs(elevenKey, 'female')) || 'EXAVITQu4vr4xnSDxMaL');

      const chamarElevenLabs = (voiceId: string) =>
        fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'xi-api-key': elevenKey,
          },
          body: JSON.stringify({
            text: spokenText.slice(0, 900),
            model_id: cleanEnv(process.env.ELEVENLABS_MODEL) || 'eleven_multilingual_v2',
            // Menos estabilidade + um pouco de estilo = entonação mais viva, menos "locutor robô"
            voice_settings: {
              stability: 0.4,
              similarity_boost: 0.8,
              style: 0.3,
              use_speaker_boost: true,
            },
          }),
          signal: AbortSignal.timeout(25000),
        });

      let res = await chamarElevenLabs(elevenVoice);
      if (!res.ok && !envVoice && effectiveGender === 'male') {
        const altVoice = await escolherVozBrasileiraElevenLabs(elevenKey, 'male');
        if (altVoice && altVoice !== elevenVoice) {
          res = await chamarElevenLabs(altVoice);
        }
      }
      if (res.ok) {
        const arrBuf = await res.arrayBuffer();
        const b64 = Buffer.from(arrBuf).toString('base64');
        return {
          audioDataUrl: `data:audio/mpeg;base64,${b64}`,
          mimeType: 'audio/mpeg',
        };
      }
      const errTxt = await res.text().catch(() => '');
      console.warn(`[VoiceAssistant] ElevenLabs HTTP ${res.status}:`, errTxt.slice(0, 200));
    } catch (err) {
      console.warn('[VoiceAssistant] Falha no ElevenLabs TTS, tentando OpenAI/Gemini:', err);
    }
  }

  // 1. OpenAI gpt-4o-mini-tts (voz humana expressiva em PT-BR) com fallback para tts-1-hd
  if (openaiKey && openaiKey.length > 20) {
    const voice = resolveOpenAIVoice(effectiveGender, params.voiceId);
    const tentativasOpenAI: Array<{ model: string; voice: string; instructions?: string }> = [
      {
        model: 'gpt-4o-mini-tts',
        voice,
        instructions:
          'Fale em português do Brasil com sotaque brasileiro natural, voz acolhedora, simpática e espontânea, como uma pessoa real mandando um áudio no WhatsApp. Use ritmo fluido, entonação viva e pausas leves nas vírgulas e pontos, sem soar robótico ou mecânico.',
      },
      {
        model: 'tts-1-hd',
        voice: effectiveGender === 'male' ? 'echo' : 'nova',
      },
    ];

    for (const tentativa of tentativasOpenAI) {
      try {
        const payload: Record<string, any> = {
          model: tentativa.model,
          voice: tentativa.voice,
          input: spokenText.slice(0, 900),
          response_format: 'opus',
          speed: 1.0,
        };
        if (tentativa.instructions) {
          payload.instructions = tentativa.instructions;
        }

        const res = await fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(18000),
        });

        if (res.ok) {
          const arrBuf = await res.arrayBuffer();
          const b64 = Buffer.from(arrBuf).toString('base64');
          return {
            audioDataUrl: `data:audio/ogg; codecs=opus;base64,${b64}`,
            mimeType: 'audio/ogg; codecs=opus',
          };
        } else {
          const errTxt = await res.text().catch(() => '');
          console.warn(`[VoiceAssistant] OpenAI ${tentativa.model} HTTP ${res.status}:`, errTxt.slice(0, 180));
        }
      } catch (err) {
        console.warn(`[VoiceAssistant] Falha no OpenAI ${tentativa.model}:`, err);
      }
    }
  }

  // 2. Gemini 2.5 Flash Preview TTS nativo (entonação conversacional brasileira + 128kbps MP3)
  if (geminiKey && geminiKey.length > 25) {
    try {
      const geminiVoice = resolveGeminiVoice(effectiveGender, params.voiceId);
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${geminiKey}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Leia exatamente o texto abaixo em português do Brasil com voz humana, calorosa, leve e espontânea, como uma pessoa real mandando um áudio amigável no WhatsApp. Faça pausas naturais nas vírgulas e pontos, sem entonação de locutor nem robótica:\n\n${spokenText.slice(0, 900)}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: geminiVoice,
                },
              },
            },
          },
        }),
        signal: AbortSignal.timeout(22000),
      });

      if (res.ok) {
        const json = await res.json();
        const inlineData = json.candidates?.[0]?.content?.parts?.[0]?.inlineData;
        if (inlineData?.data) {
          const rawBuf = Buffer.from(inlineData.data, 'base64');
          const inlineMime = String(inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000').toLowerCase();

          let mp3Buffer: Buffer;
          if (inlineMime.includes('mp3') || inlineMime.includes('mpeg')) {
            mp3Buffer = rawBuf;
          } else {
            const rateMatch = inlineMime.match(/rate=(\d+)/);
            const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
            mp3Buffer = await encodePcm16ToMp3Buffer(rawBuf, sampleRate);
          }

          if (mp3Buffer.length > 0) {
            return {
              audioDataUrl: `data:audio/mpeg;base64,${mp3Buffer.toString('base64')}`,
              mimeType: 'audio/mpeg',
            };
          }
        }
      } else {
        const errText = await res.text().catch(() => '');
        console.warn('[VoiceAssistant] Gemini TTS retornou erro:', res.status, errText.slice(0, 200));
      }
    } catch (err) {
      console.warn('[VoiceAssistant] Falha no Gemini TTS, usando fallback PT-BR:', err);
    }
  }

  // 3. Motor de Voz PT-BR fallback (sem chave externa — apenas voz feminina padrão do Google Translate)
  if (effectiveGender === 'male') {
    console.warn('[VoiceAssistant] Aviso: usando fallback PT-BR sem chave Gemini/OpenAI; voz masculina requer GEMINI_API_KEY ou OPENAI_API_KEY.');
  }
  try {
    const rawChunks = spokenText.match(/[^.!?]+[.!?]*/g) || [spokenText];
    const chunks: string[] = [];

    for (const part of rawChunks) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (trimmed.length <= 180) {
        chunks.push(trimmed);
      } else {
        const words = trimmed.split(' ');
        let current = '';
        for (const w of words) {
          if ((current + ' ' + w).trim().length > 180) {
            if (current) chunks.push(current.trim());
            current = w;
          } else {
            current = (current + ' ' + w).trim();
          }
        }
        if (current) chunks.push(current.trim());
      }
    }

    const buffers: Buffer[] = [];
    for (const chunk of chunks.slice(0, 5)) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=pt-BR&client=tw-ob&q=${encodeURIComponent(
        chunk
      )}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const arr = await res.arrayBuffer();
        buffers.push(Buffer.from(arr));
      }
    }

    if (buffers.length > 0) {
      const combined = Buffer.concat(buffers);
      return {
        audioDataUrl: `data:audio/mpeg;base64,${combined.toString('base64')}`,
        mimeType: 'audio/mpeg',
      };
    }
  } catch (err) {
    console.warn('[VoiceAssistant] Erro ao sintetizar voz PT-BR:', err);
  }

  return null;
}
