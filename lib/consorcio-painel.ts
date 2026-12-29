import { dataLimitePagamentoBoleto, type BoletoConsorcioItem, type CotaConsorcioItem } from './consorcio-utils';

const formatoSP = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
export const diaSP = (data = new Date()) => formatoSP.format(data);

export function destinoAviso(grupo: string, telefone: string) {
  const digitos = (telefone || '').replace(/\D/g, '');
  return (grupo || '').trim() || (digitos.length < 10 ? '' : digitos.startsWith('55') ? digitos : '55' + digitos);
}

export function semBaixaVencido(b: Pick<BoletoConsorcioItem, 'vencimento' | 'pagoEm' | 'statusEnvio'>, hoje: string) {
  return !b.pagoEm && b.statusEnvio !== 'cancelado' && /^\d{4}-\d{2}-\d{2}$/.test(b.vencimento)
    && dataLimitePagamentoBoleto(b.vencimento) < hoje;
}

export function mesRelativo(mes: string, delta: number) {
  const [ano, numero] = mes.split('-').map(Number);
  return new Date(Date.UTC(ano, numero - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function agendaMensal(cotas: CotaConsorcioItem[], mes: string) {
  const inicio = new Date(mes + '-01T00:00:00Z');
  const total = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 0)).getUTCDate();
  const dias = Array.from({ length: total }, () => [] as CotaConsorcioItem[]);
  for (const c of cotas) {
    if (c.status === 'cancelada' || c.status === 'quitada' || !Number.isInteger(c.diaAssembleia) || c.diaAssembleia < 1) continue;
    dias[Math.min(total, c.diaAssembleia) - 1].push(c);
  }
  return dias;
}

export function proximasNaSemana(cotas: CotaConsorcioItem[], hoje: string) {
  const mes = hoje.slice(0, 7);
  const dias = agendaMensal(cotas, mes).concat(agendaMensal(cotas, mesRelativo(mes, 1)));
  const inicio = Number(hoje.slice(-2)) - 1;
  return dias.slice(inicio, inicio + 7).reduce((total, lista) => total + lista.length, 0);
}

export function cadastrosPorMes(cotas: CotaConsorcioItem[], mes: string) {
  const meses = Array.from({ length: 6 }, (_, i) => ({ mes: mesRelativo(mes, i - 5), total: 0, contempladas: 0 }));
  for (const c of cotas) {
    if (!c.createdAt || !Number.isFinite(Date.parse(c.createdAt))) continue;
    const chave = diaSP(new Date(c.createdAt)).slice(0, 7);
    const item = meses.find(m => m.mes === chave);
    if (item) {
      item.total++;
      if (c.status === 'contemplada') item.contempladas++;
    }
  }
  return meses;
}
