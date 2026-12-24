'use client';
import { useState, useEffect } from 'react';
import { store, type PlanoConta, type Portador, type Lancamento, uid } from '../lib/store';
import { Camera, Mic, Paperclip, Sparkles, Square } from 'lucide-react';
import { toast } from 'sonner';
import { askClaude } from '../lib/claude-client';

interface GeminiQuickEntryProps {
  empresaId: string;
  onSuccess: () => void;
}

interface Attachment {
  base64: string;
  mimeType: string;
  name: string;
}

const SpeechRecognition = typeof window !== 'undefined'
  ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
  : null;

export default function GeminiQuickEntry({ empresaId, onSuccess }: GeminiQuickEntryProps) {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [fileData, setFileData] = useState<Attachment | null>(null);
  const [detected, setDetected] = useState<Partial<Lancamento> | null>(null);
  const [planoContas, setPlanoContas] = useState<PlanoConta[]>([]);
  const [portadores, setPortadores] = useState<Portador[]>([]);

  // Estados e funções para comando de voz (Voice AI)
  const [isListening, setIsListening] = useState(false);

  const toggleListening = () => {
    if (!SpeechRecognition) {
      toast.success('Seu navegador não suporta reconhecimento de voz. Experimente no Google Chrome ou Edge.');
      return;
    }
    
    if (isListening) {
      const recognition = (window as any)._recognition;
      if (recognition) {
        recognition.stop();
      }
      setIsListening(false);
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = 'pt-BR';
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsListening(true);
      };

      rec.onerror = (e: any) => {
        console.error('Erro no Speech Recognition:', e);
        setIsListening(false);
      };

      rec.onend = () => {
        setIsListening(false);
      };

      rec.onresult = (event: any) => {
        const resultText = event.results[0][0].transcript;
        setText(resultText);
        // Disparar análise de IA imediatamente
        setTimeout(() => {
          handleParseSpeech(resultText);
        }, 100);
      };

      (window as any)._recognition = rec;
      rec.start();
    } catch (err) {
      console.error(err);
      setIsListening(false);
    }
  };

  useEffect(() => {
    setPlanoContas(store.getPlanoContas(empresaId).filter(p => p.nivel === 3 && p.ativo));
    setPortadores(store.getPortadores(empresaId).filter(p => p.ativo));
  }, [empresaId]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setDetected(null);
    const reader = new FileReader();
    reader.onerror = () => toast.error('Não foi possível ler o arquivo.');
    reader.onload = () => {
      const base64String = (reader.result as string).split(',')[1];
      setFileData({
        base64: base64String,
        mimeType: file.type,
        name: file.name
      });
      // Sugerir ao usuário que a IA lerá o comprovante
      if (!text.trim()) {
        setText(`Lançar transação conforme comprovante "${file.name}" anexado`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleParse = async () => {
    if (loading || (!text.trim() && !fileData)) return;
    await parseContent(text, fileData);
  };

  const handleParseSpeech = async (speechText: string) => {
    if (!speechText.trim()) return;
    await parseContent(speechText, null);
  };

  const parseContent = async (inputText: string, file: Attachment | null) => {
    setLoading(true);
    setDetected(null);

    const hoje = new Date().toISOString().split('T')[0];
    const ontemD = new Date(); ontemD.setDate(ontemD.getDate() - 1);
    const ontem = ontemD.toISOString().split('T')[0];

    const promptText = `Você é um robô assistente especializado em contabilidade financeira para a Privilege Consultoria.
Analise a descrição textual fornecida: "${inputText}".
${file ? 'Analise também visualmente o arquivo de comprovante/fatura/nota fiscal anexado e extraia prioritariamente dele os valores exatos, data do pagamento e descrição.' : ''}

Com base nesses dados, preencha o lançamento financeiro e escolha a subconta contábil mais apropriada do Plano de Contas e o Portador mais apropriado das listas fornecidas abaixo:

PLANO DE CONTAS DISPONÍVEL (Subcontas Nível 3):
${planoContas.map(p => `- ID: ${p.id}, CÓDIGO: ${p.codigo}, DESCRIÇÃO: ${p.descricao}, TIPO: ${p.tipo}`).join('\n')}

PORTADORES DISPONÍVEIS:
${portadores.map(p => `- ID: ${p.id}, NOME: ${p.nome}`).join('\n')}

Retorne estritamente um objeto JSON válido sem blocos de código markdown contendo:
{
  "descricao": "Descrição curta do lançamento (ex: Pagamento de Lentes Essilor, Recebimento Pix Cliente João, Tarifa Bancária)",
  "valor": 123.45,
  "tipo": "receita" ou "despesa",
  "data": "AAAA-MM-DD" (data do pagamento extraída do comprovante/texto, se for hoje use "${hoje}", se ontem use "${ontem}", senão deduza),
  "planoContaId": "ID do plano de contas mais adequado",
  "portadorId": "ID do portador mais adequado",
  "status": "realizado"
}
Se o documento/texto não especificar o portador ou plano de contas, escolha a categoria mais lógica do plano e o primeiro portador como padrão.`;

    const parts: any[] = [{ text: promptText }];
    if (file) {
      parts.push({
        inlineData: {
          mimeType: file.mimeType,
          data: file.base64
        }
      });
    }

    try {
      if (!file) {
        const promptText = parts.map(p => p.text || '').join('\n');
        const rawText = await askClaude({
          prompt: promptText,
          jsonMode: true,
          maxTokens: 1200,
        });
        if (!rawText) throw new Error('Falha ao conectar com a IA.');
        const parsed = JSON.parse(rawText.trim());
        setDetected(parsed);
      } else {
        const response = await fetch('/api/ai/gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'gemini-2.5-flash',
            contents: [{ parts }],
            generationConfig: { responseMimeType: "application/json" }
          }),
        });
        if (!response.ok) throw new Error('Falha ao conectar com o Gemini.');
        const data = await response.json();
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText.trim());
          setDetected(parsed);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error('Erro ao processar o arquivo/texto com o Gemini AI. Verifique se o arquivo não é muito grande ou se está em formato válido.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = () => {
    if (!detected || loading) return;
    if (!empresaId || empresaId !== store.getSafeEmpresaId(sessionStorage.getItem('cf_empresa_sel'))) {
      toast.error('Confira a empresa selecionada antes de continuar.');
      return;
    }
    const amount = Number(detected.valor);
    const date = detected.data;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date || !Number.isFinite(amount) || amount <= 0 ||
        typeof detected.descricao !== 'string' || !detected.descricao.trim()) {
      toast.error('Confira a descrição, a data e o valor.');
      return;
    }
    if (!selectedPc || !selectedPort || selectedPc.tipo !== detected.tipo ||
        (detected.tipo !== 'receita' && detected.tipo !== 'despesa')) {
      toast.error('Escolha a conta e o portador para este tipo de lançamento.');
      return;
    }
    const item: Lancamento = {
      id: uid(),
      empresaId,
      data: date,
      descricao: detected.descricao || 'Lançamento via IA',
      valor: amount,
      tipo: (detected.tipo as 'receita' | 'despesa') || 'despesa',
      planoContaId: selectedPc.id,
      portadorId: selectedPort.id,
      status: 'realizado',
      origem: 'manual' as const,
      attachmentName: fileData?.name,
      attachmentData: fileData?.base64,
      createdAt: new Date().toISOString(),
    };
    try {
      store.saveLancamento(item);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar o lançamento.');
      return;
    }
    setText('');
    setFileData(null);
    setDetected(null);
    onSuccess();
  };

  const handleClearFile = () => {
    setFileData(null);
    if (text.startsWith('Lançar transação conforme comprovante')) {
      setText('');
    }
  };

  const selectedPc = planoContas.find(p => p.id === detected?.planoContaId);
  const selectedPort = portadores.find(p => p.id === detected?.portadorId);

  return (
    <div className="card" style={{ marginBottom: 24, border: '1px solid rgba(96,0,0,0.15)', background: 'linear-gradient(135deg, rgba(96,0,0,0.03) 0%, var(--dk-bg-ffffff, #ffffff) 100%)', boxShadow: 'var(--shadow-sm)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <Sparkles size={22} aria-hidden="true" />
        <div>
          <h3 style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--accent)' }}>Lançamento assistido</h3>
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Digite, fale ou anexe um comprovante. Confira os dados sugeridos pela IA antes de salvar.</p>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="gemini-entrada" style={{ display: 'flex', gap: 8 }}>
          <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
            <input
              type="text"
              className="form-control"
              placeholder={isListening ? "Ouvindo... Fale o lançamento e eu identificarei " : "Ex: Recebi R$ 350,00 via Pix ontem para o Caixa Geral..."}
              value={text}
              onChange={e => { setText(e.target.value); setDetected(null); }}
              disabled={loading}
              style={{ 
                fontSize: 14.5, 
                flex: 1, 
                paddingRight: '40px',
                borderColor: isListening ? 'var(--red)' : undefined, 
                boxShadow: isListening ? '0 0 0 3px rgba(239, 68, 68, 0.15)' : undefined 
              }}
              onKeyDown={e => e.key === 'Enter' && handleParse()}
            />
            <button
              type="button"
              onClick={toggleListening}
              disabled={loading}
              title={isListening ? "Parar gravação" : "Falar lançamento contábil (Voz)"}
              style={{
                position: 'absolute',
                right: '8px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                fontSize: '16px',
                padding: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isListening ? 'var(--red)' : 'var(--text-muted)',
                zIndex: 10
              }}
              className={isListening ? 'animate-pulse' : ''}
            >
              {isListening ? <Square size={18}/> : <Mic size={18}/>}
            </button>
          </div>

          <input type="file" accept="image/*" capture="environment" hidden id="receipt-camera" onChange={handleFileChange} />
          <button type="button" disabled={loading} className="btn btn-secondary receipt-camera"
            aria-label="Fotografar comprovante" title="Fotografar comprovante"
            onClick={() => document.getElementById('receipt-camera')?.click()}><Camera size={18}/></button>
          <input
            type="file"
            accept="image/*,application/pdf"
            id="gemini-file-upload"
            onChange={handleFileChange}
            disabled={loading}
            style={{ display: 'none' }}
          />

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => document.getElementById('gemini-file-upload')?.click()}
            disabled={loading}
            title="Anexar Comprovante ou Nota Fiscal (Imagem/PDF)"
            style={{ padding: '10px 14px', fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Paperclip size={16}/> {fileData ? 'Alterar' : 'Anexar'}
          </button>

          <button
            className="btn btn-primary"
            onClick={handleParse}
            disabled={loading || (!text.trim() && !fileData)}
            style={{ padding: '10px 18px' }}
          >
            {loading ? 'Processando...' : '→ Identificar'}
          </button>
        </div>

        {fileData && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(96,0,0,0.06)', padding: '6px 12px', borderRadius: 20, width: 'fit-content', border: '1px solid rgba(96,0,0,0.1)' }}>
            <span style={{ fontSize: 14, color: 'var(--accent)', fontWeight: 600 }}>📄 {fileData.name}</span>
            <button
              type="button"
              onClick={handleClearFile}
              style={{ background: 'transparent', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}
              title="Remover anexo"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {detected && (
        <div style={{ marginTop: 16, padding: 14, borderRadius: 10, background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 14, fontWeight: 600, textTransform: 'uppercase', color: 'var(--accent)', letterSpacing: 0.5, marginBottom: 8 }}>
            Confira os dados antes de salvar
          </div>
          <div className="receipt-review">
            <label>Descrição<input className="form-control" value={detected.descricao ?? ''}
              onChange={e => setDetected({ ...detected, descricao: e.target.value })} /></label>
            <label>Valor (R$)<input className="form-control" type="number" step="0.01" min="0.01" inputMode="decimal"
              value={detected.valor ?? ''} onChange={e => setDetected({ ...detected, valor: e.target.value ? Number(e.target.value) : undefined })}/></label>
            <label>Data<input className="form-control" type="date" value={detected.data ?? ''}
              onChange={e => setDetected({ ...detected, data: e.target.value })}/></label>
            <label>Tipo<select className="form-control" value={detected.tipo ?? ''}
              onChange={e => setDetected({ ...detected, tipo: e.target.value as Lancamento['tipo'], planoContaId: '' })}>
              <option value="">Selecione</option><option value="receita">Receita</option><option value="despesa">Despesa</option>
            </select></label>
            <label>Plano de contas<select className="form-control" value={selectedPc?.tipo === detected.tipo ? selectedPc?.id || '' : ''}
              onChange={e => setDetected({ ...detected, planoContaId: e.target.value })}>
              <option value="">Selecione</option>
              {planoContas.filter(p => p.tipo === detected.tipo).map(p => <option key={p.id} value={p.id}>{p.codigo} · {p.descricao}</option>)}
            </select></label>
            <label>Portador<select className="form-control" value={selectedPort?.id || ''}
              onChange={e => setDetected({ ...detected, portadorId: e.target.value })}>
              <option value="">Selecione</option>
              {portadores.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select></label>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button className="btn btn-secondary btn-sm" onClick={() => setDetected(null)}>✕ Cancelar</button>
            <button className="btn btn-primary btn-sm" onClick={handleConfirm}>✓ Confirmar Lançamento</button>
          </div>
        </div>
      )}
    </div>
  );
}
