// Caso real (03/12/2026): HEAD dps/{id} voltou 400 (homologação, emissão por procuração) e a tela
// mostrava "Sefin respondeu HTTP 400. Não foi possível confirmar a emissão. Transmita de novo" para sempre.
import { describe, expect, it } from 'vitest';
import { SefinIndisponivelError, dpsJaExiste, type Transporte } from './sefin';

function sefinFalso(respostas: Record<string, number>): { transporte: Transporte; chamadas: string[] } {
  const chamadas: string[] = [];
  const transporte: Transporte = async (metodo, caminho) => {
    chamadas.push(`${metodo} ${caminho}`);
    return { status: respostas[metodo] ?? 404, corpo: '' };
  };
  return { transporte, chamadas };
}

describe('Consulta "a DPS já existe?" antes de transmitir', () => {
  it('200 existe, 404 não existe', async () => {
    expect(await dpsJaExiste(sefinFalso({ HEAD: 200 }).transporte, 'DPS1')).toBe(true);
    expect(await dpsJaExiste(sefinFalso({ HEAD: 404 }).transporte, 'DPS1')).toBe(false);
  });

  it('400 no HEAD não é "Sefin fora do ar": confere com GET', async () => {
    const naoExiste = sefinFalso({ HEAD: 400, GET: 404 });
    expect(await dpsJaExiste(naoExiste.transporte, 'DPS1')).toBe(false);
    expect(naoExiste.chamadas).toEqual(['HEAD dps/DPS1', 'GET dps/DPS1']);
    expect(await dpsJaExiste(sefinFalso({ HEAD: 400, GET: 200 }).transporte, 'DPS1')).toBe(true);
  });

  it('se nem o GET responde (4xx), segue para a transmissão, que traz o motivo e não duplica', async () => {
    expect(await dpsJaExiste(sefinFalso({ HEAD: 400, GET: 400 }).transporte, 'DPS1')).toBe(false);
    expect(await dpsJaExiste(sefinFalso({ HEAD: 403, GET: 403 }).transporte, 'DPS1')).toBe(false);
  });

  it('instabilidade de verdade continua "incerto" (transmita de novo)', async () => {
    await expect(dpsJaExiste(sefinFalso({ HEAD: 503 }).transporte, 'DPS1')).rejects.toBeInstanceOf(SefinIndisponivelError);
    await expect(dpsJaExiste(sefinFalso({ HEAD: 429 }).transporte, 'DPS1')).rejects.toBeInstanceOf(SefinIndisponivelError);
    await expect(dpsJaExiste(sefinFalso({ HEAD: 400, GET: 502 }).transporte, 'DPS1')).rejects.toBeInstanceOf(SefinIndisponivelError);
  });
});
