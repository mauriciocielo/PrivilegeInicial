import type { NfsE } from '../store';

export type EstadoItem = 'pendente' | 'enviando' | 'autorizada' | 'rejeitada' | 'incerta' | 'cancelada' | 'revisar';
export type ItemLote = {
  nota: NfsE;
  estado: EstadoItem;
  numero?: string;
  historico: { data: string; estado: EstadoItem; mensagem: string }[];
};
export type LoteSalvo = { id: string; criado: string; itens: ItemLote[] };
export type ResumoLote = { id: string; criado: string; total: number; pendentes: number };

export function podeRetomar(item: ItemLote) {
  return item.estado === 'pendente' || item.estado === 'incerta';
}

// Uma autorização já persistida prevalece mesmo que a aba tenha fechado antes da resposta.
export function conciliarItem(item: ItemLote, atual?: Partial<NfsE>): ItemLote {
  if (atual?.status === 'cancelada') return { ...item, estado: 'cancelada' };
  if (atual?.chaveAcesso || atual?.status === 'emitida') return { ...item, estado: 'autorizada', numero: atual.numero };
  if (atual && (atual.empresaId !== item.nota.empresaId ||
      atual.dataCompetencia !== item.nota.dataCompetencia ||
      Number(atual.valorServicos) !== Number(item.nota.valorServicos) ||
      String(atual.tomadorCnpjCpf || '').replace(/\D/g, '') !== String(item.nota.tomadorCnpjCpf || '').replace(/\D/g, '') ||
      atual.discriminacao !== item.nota.discriminacao)) return { ...item, estado: 'revisar' };
  return item;
}

export function validarFila(itens: NfsE[], empresaId: string) {
  if (!Array.isArray(itens) || !itens.length || itens.length > 1000) return false;
  const ids = new Set<string>();
  for (const n of itens) {
    if (!n || typeof n.id !== 'string' || !n.id || ids.has(n.id) || n.empresaId !== empresaId ||
        n.chaveAcesso || n.status !== 'rascunho' || !(Number(n.valorServicos) > 0)) return false;
    ids.add(n.id);
  }
  return true;
}
