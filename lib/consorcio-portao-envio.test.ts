import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

// Portão real do baileys-manager (sem mock): nada abre conexão, o bloqueio acontece antes.
vi.mock('./email-db', () => ({ getEmailDbPool: () => null }));

const {
  envioBloqueadoNoNumeroConsorcio,
  sendBaileysLiveMessage,
  sendBaileysReaction,
  sendBaileysPresence,
  ehSessaoConsorcio,
} = await import('./baileys-manager');

const CONSORCIO = 'consorcio_u-joao-teste';

describe('Portão do número de consórcio: nenhuma outra IA ou recurso envia por ele', () => {
  it('sem liberação do consórcio, qualquer envio pelo número consorcio_* é recusado', async () => {
    // Léo, escritório, NFS-e, monitor, campanhas, respostas de IA: nenhum passa a liberação
    for (const options of [undefined, {}, { remetente: { nome: 'Léo', sentBy: 'bot' as const } }]) {
      const r = await sendBaileysLiveMessage('5546988887777', 'Oi! Aqui é o Léo', options, CONSORCIO);
      expect(r.sent).toBe(false);
      expect(r.queued).toBeUndefined();
    }
  });

  it('reação automática e "digitando…" também não saem pelo número do consórcio', async () => {
    expect(await sendBaileysReaction('5546988887777', '👀', { remoteJid: 'x@s.whatsapp.net' }, CONSORCIO)).toBe(false);
    await expect(sendBaileysPresence('5546988887777', 'composing', CONSORCIO)).resolves.toBeUndefined();
  });

  it('só o que o consórcio libera passa; outros números não são afetados', () => {
    expect(envioBloqueadoNoNumeroConsorcio(CONSORCIO)).toBe(true);
    expect(envioBloqueadoNoNumeroConsorcio(CONSORCIO, false)).toBe(true);
    expect(envioBloqueadoNoNumeroConsorcio(CONSORCIO, true)).toBe(false);
    expect(envioBloqueadoNoNumeroConsorcio('default')).toBe(false);
    expect(envioBloqueadoNoNumeroConsorcio('pessoal_u1')).toBe(false);
    expect(ehSessaoConsorcio('consorcio_x')).toBe(true);
    expect(ehSessaoConsorcio('default')).toBe(false);
  });
});

describe('Quem libera envio pelo número do consórcio (lista fechada)', () => {
  const raiz = join(__dirname, '..');
  const ler = (p: string) => readFileSync(join(raiz, p), 'utf8');

  it('só arquivos do consórcio, o envio manual do painel e a fila usam liberadoConsorcio: true', () => {
    const permitidos = new Set([
      'lib/consorcio-service.ts',
      'lib/consorcio-disparo-lote.ts',
      'lib/consorcio-comunicados.ts',
      'app/api/consorcio/route.ts',
      'app/api/consorcio/perfil-usuario/route.ts',
      'lib/baileys-manager.ts',
    ]);
    const usam: string[] = [];
    const varrer = (dir: string) => {
      for (const nome of readdirSync(join(raiz, dir))) {
        const rel = `${dir}/${nome}`;
        if (statSync(join(raiz, rel)).isDirectory()) varrer(rel);
        else if (/\.(ts|tsx)$/.test(nome) && !/\.test\.ts$/.test(nome) && ler(rel).includes('liberadoConsorcio: true')) usam.push(rel);
      }
    };
    varrer('lib');
    varrer('app');
    varrer('components');
    expect(usam.length).toBeGreaterThan(3);
    for (const f of usam) expect(permitidos.has(f), `${f} não pode liberar envio pelo número do consórcio`).toBe(true);
  });

  it('respostas e rotinas de IA do consórcio não são liberadas', () => {
    const svc = ler('lib/consorcio-service.ts');
    const trecho = (inicio: string) => {
      const i = svc.indexOf(inicio);
      const j = svc.indexOf('\nexport ', i + 10);
      return svc.slice(i, j === -1 ? undefined : j);
    };
    for (const fn of [
      'export async function executarAssistenteConsorcio(',
      'export async function executarRotinaMatinalConsorcio(',
      'export async function executarFollowUpLanceConsorcio(',
      'export async function executarFollowUpLeadsZoeConsorcio(',
    ]) {
      expect(svc.includes(fn), fn).toBe(true);
      expect(trecho(fn).includes('liberadoConsorcio'), `${fn} não pode enviar pelo número do consórcio`).toBe(false);
    }
  });

  it('fila de envio: item do número do consórcio só sai com a marca gravada ao passar pelo portão', () => {
    const bm = ler('lib/baileys-manager.ts');
    expect(bm).toContain('liberadoConsorcio: item.liberado_consorcio === true');
    expect(bm).toContain('params.options?.liberadoConsorcio === true');
    expect(bm).toContain('manual_consorcio IS TRUE');
    expect(bm).not.toMatch(/: \{ liberadoConsorcio: true \},\s*ownerAlvo/);
  });

  it('o robô (sentBy bot) nunca é liberado; só o que o consultor enviou manualmente', () => {
    expect(ler('lib/whatsapp-service.ts')).toContain("liberadoConsorcio: params.sentBy === 'consultor' && params.manual === true");
  });
});
