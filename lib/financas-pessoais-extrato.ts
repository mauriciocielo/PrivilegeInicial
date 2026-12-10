// ============================================================
// EXTRAÇÃO DE TRANSAÇÕES DE EXTRATO BANCÁRIO (PDF / IMAGEM)
// ============================================================
// Compartilhado entre a API web (/api/financas-pessoais/importar-extrato)
// e o atendimento do Léo no WhatsApp.

import { generateText, stripJsonFences } from './ai-provider';
import { lerImagemComVision } from './whatsapp-premium-plus';
import type { TransacaoExtratoPf } from './financas-pessoais-wealth';

/** Transcreve páginas em imagem de um extrato bancário escaneado para texto tabular. */
export async function transcreverImagensExtrato(imagens: string[]): Promise<string> {
  const validas = (Array.isArray(imagens) ? imagens : [])
    .filter((u) => typeof u === 'string' && u.startsWith('data:image/'))
    .slice(0, 6);
  if (validas.length === 0) return '';

  const textos: string[] = [];
  for (const imgUrl of validas) {
    const t = await lerImagemComVision({
      mediaUrl: imgUrl,
      instrucao:
        'Esta é uma página de extrato bancário brasileiro (ou comprovante financeiro). Transcreva TODAS as linhas de movimentação visíveis exatamente como aparecem, mantendo data, histórico/descrição, favorecido, valor e indicação de débito/saída (D/-) ou crédito/entrada (C/+). Inclua o cabeçalho com período/banco se houver. Somente o texto, sem comentários.',
      maxTokens: 2500,
      timeoutMs: 28000,
    });
    if (t) textos.push(t);
  }
  return textos.join('\n').trim();
}

/**
 * A IA às vezes lê "01/12" (dia/mês) como mês/dia e devolve 2026-01-12. Confere no texto do extrato:
 * se "12/01" não aparece e "01/12" aparece, a data certa é 2026-12-01.
 * Caso Maurício (10/12/2026): o extrato de dezembro caiu em janeiro, março, abril, julho e outubro.
 */
export function corrigirDataInvertidaExtrato(iso: string, textoExtrato: string): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const [, ano, mes, dia] = m;
  if (Number(dia) > 12 || dia === mes) return iso; // dia > 12 não tem como estar invertido
  const texto = String(textoExtrato || '');
  const aparece = (dd: string, mm: string) =>
    new RegExp(`(?<!\\d)${dd}\\s*[/.-]\\s*${mm}(?!\\d)`).test(texto) ||
    new RegExp(`(?<!\\d)${Number(dd)}\\s*/\\s*${mm}(?!\\d)`).test(texto);
  const comoVeio = aparece(dia, mes); // "12/01" no texto confirma 12 de janeiro
  const invertida = aparece(mes, dia); // "01/12" no texto indica 1º de dezembro
  return !comoVeio && invertida ? `${ano}-${dia}-${mes}` : iso;
}

/** Usa IA para extrair todas as movimentações reais (entradas e saídas) do texto de um extrato PDF. */
export async function extrairTransacoesPdfComIA(textoPdf: string): Promise<TransacaoExtratoPf[]> {
  const limpo = (textoPdf || '').trim();
  if (limpo.length < 20) return [];

  const anoAtual = new Date().getFullYear();
  const trecho = limpo.slice(0, 24000);
  const prompt = `Você é um extrator de transações de extratos bancários brasileiros (PDF convertido em texto).
Extraia TODAS as movimentações reais (entradas e saídas) do texto abaixo.
REGRAS IMPORTANTES:
- IGNORE cabeçalhos, dados da conta, "Saldo Anterior", "Saldo do Dia", "SALDO DIA", "Saldo Final", "Saldo Disponível", "Total de Entradas/Saídas".
- As datas do extrato estão no padrão brasileiro, DIA primeiro: "01/12" é 1º de dezembro (YYYY-12-01), NUNCA 12 de janeiro.
- Se a data não tiver ano, use o ano que aparecer no cabeçalho do extrato (ou ${anoAtual}).
- Formate data como YYYY-MM-DD.
- valor deve ser número positivo (ex: 85.5).
- tipo deve ser "receita" (crédito/entrada/pix recebido/CRED/C/+) ou "despesa" (débito/saída/pagamento/compra/pix enviado/DEB/D/-).
- Responda APENAS JSON válido no formato:
{"transacoes":[{"data":"2026-11-15","descricao":"Supermercado Muffato","valor":185.4,"tipo":"despesa"}]}

Texto do extrato PDF:
${trecho}`;

  try {
    const ai = await generateText({
      system: 'Responda estritamente em JSON válido.',
      prompt,
      jsonMode: true,
      temperature: 0.05,
      maxTokens: 3500,
      timeoutMs: 22000,
    });

    if (!ai.text) return [];
    const parsed = JSON.parse(stripJsonFences(ai.text));
    const arr = Array.isArray(parsed?.transacoes) ? parsed.transacoes : [];

    const out: TransacaoExtratoPf[] = [];
    for (const item of arr) {
      const dataStr = String(item?.data || '').trim();
      const val = Math.round(Math.abs(Number(item?.valor || 0)) * 100) / 100;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataStr) || !Number.isFinite(val) || val <= 0) continue;
      out.push({
        data: corrigirDataInvertidaExtrato(dataStr, trecho),
        descricao: String(item?.descricao || 'Movimentação bancária (PDF)').trim().slice(0, 120),
        valor: val,
        tipo: item?.tipo === 'receita' ? 'receita' : 'despesa',
      });
    }
    return out;
  } catch (err) {
    console.warn('Extração IA de extrato PDF falhou (usando parser heurístico):', err);
    return [];
  }
}
