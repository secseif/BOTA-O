'use client'

import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MainLayout } from '@/components/MainLayout';
import { 
  Send, 
  Sparkles, 
  Trash2, 
  User, 
  Bot, 
  Lightbulb,
  MessageSquare,
  Plus,
  ArrowRight,
  HelpCircle,
  TrendingUp,
  ShieldAlert,
  CalendarDays,
  Image as ImageIcon,
  X,
  Paperclip,
  CheckCircle,
  Clock,
  Download
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell 
} from 'recharts';

interface AttachedImage {
  id: string;
  name: string;
  type: string;
  data: string; // Base64 data URI
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: Date;
  attachedImages?: string[]; // Preview URLs for rendering user attachments
}

const SUGGESTED_PROMPTS = [
  {
    category: 'Criação 5W2H',
    title: 'Sugerir plano para vazamento',
    text: 'Crie um rascunho de plano 5W2H completo sobre detecção e reparo de um vazamento de óleo hidráulico na prensa principal.',
    icon: ShieldAlert,
    color: 'text-rose-500'
  },
  {
    category: 'Procedimentos',
    title: 'Como estruturar uma Rotina',
    text: 'Pode me dar um roteiro de melhores práticas para estruturar e automatizar uma rotina de checagem mecânica antes do início do turno?',
    icon: TrendingUp,
    color: 'text-amber-500'
  },
  {
    category: 'Engajamento',
    title: 'Como funciona a Gamificação?',
    text: 'Como funciona o sistema de pontuação e gamificação dos planos de ação criados pelo bot? Como motivar minha equipe com isso?',
    icon: Sparkles,
    color: 'text-emerald-500'
  },
  {
    category: 'Relatórios & Gráficos',
    title: 'Análise de Equipes',
    text: 'Me mande um relatório das equipes pra saber quem já concluiu ou não as atividades atribuídas, quero em gráfico!',
    icon: CalendarDays,
    color: 'text-blue-500'
  }
];

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<AttachedImage[]>([]);
  
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll on new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const resizeAndCompressImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const rawResult = event.target?.result as string;
          const img = new window.Image();
          img.onload = () => {
            try {
              const canvas = document.createElement('canvas');
              const maxDim = 1024; // Resolução ideal para o Gemini interpretar texto mantendo o corpo levíssimo
              let width = img.width;
              let height = img.height;

              if (width > height) {
                if (width > maxDim) {
                  height = Math.round((height * maxDim) / width);
                  width = maxDim;
                }
              } else {
                if (height > maxDim) {
                  width = Math.round((width * maxDim) / height);
                  height = maxDim;
                }
              }

              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(img, 0, 0, width, height);
                // Comprime como JPEG com qualidade progressiva de 75%
                const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.75);
                resolve(compressedDataUrl);
              } else {
                resolve(rawResult);
              }
            } catch (canvasErr) {
              console.warn('Sandbox or browser restricted canvas ops; falling back to raw base64:', canvasErr);
              resolve(rawResult);
            }
          };
          img.onerror = () => {
            resolve(rawResult);
          };
          img.src = rawResult;
        } catch (imgErr) {
          console.error('Image loading initialization failed, falling back to raw:', imgErr);
          resolve(event.target?.result as string);
        }
      };
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) {
        alert('Por favor, envie apenas arquivos de imagem para extração (fotos/prints).');
        continue;
      }

      try {
        const compressedData = await resizeAndCompressImage(file);
        setAttachedFiles((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            name: file.name,
            type: 'image/jpeg',
            data: compressedData
          }
        ]);
      } catch (err) {
        console.error('Erro ao processar imagem:', err);
      }
    }

    e.target.value = ''; // Reset file input
  };

  const removeAttachedFile = (id: string) => {
    setAttachedFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const handleSendMessage = async (rawText: string) => {
    const textToSend = rawText.trim();
    if (!textToSend && attachedFiles.length === 0 || isLoading) return;

    setErrorMsg(null);
    setInput('');

    const userAttachments = attachedFiles.map((f) => f.data);
    const apiAttachmentsPayload = attachedFiles.map((f) => ({
      mimeType: f.type,
      data: f.data
    }));

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: textToSend || 'Análise de imagens anexadas.',
      timestamp: new Date(),
      attachedImages: userAttachments
    };

    setMessages(prev => [...prev, userMessage]);
    setAttachedFiles([]); // Clear queue immediately for responsive feeling
    setIsLoading(true);

    try {
      // Mandar histórico recente estruturado
      const historyToSend = [...messages, userMessage].slice(-15).map(m => ({
        role: m.role,
        text: m.text
      }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          messages: historyToSend,
          images: apiAttachmentsPayload
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Falha ao buscar resposta do modelo.');
      }

      if (!res.body) {
        throw new Error('Readable stream não suportado neste navegador.');
      }

      const botMessageId = crypto.randomUUID();
      const botMessage: ChatMessage = {
        id: botMessageId,
        role: 'assistant',
        text: '',
        timestamp: new Date()
      };

      setMessages(prev => [...prev, botMessage]);
      setIsLoading(false);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let done = false;
      let accumulatedText = '';

      while (!done) {
        const { value, done: readerDone } = await reader.read();
        done = readerDone;
        if (value) {
          const chunk = decoder.decode(value, { stream: !done });
          accumulatedText += chunk;
          
          setMessages(prev => prev.map(m => {
            if (m.id === botMessageId) {
              return { ...m, text: accumulatedText };
            }
            return m;
          }));
        }
      }
    } catch (err: any) {
      console.error('Error during chatbot call:', err);
      setErrorMsg(err.message || 'Ocorreu um erro ao chamar o Assistente de Inteligência Artificial.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage(input);
    }
  };

  const clearChat = () => {
    if (confirm('Deseja limpar todo o histórico desta conversa?')) {
      setMessages([]);
      setErrorMsg(null);
    }
  };

  // Helper helper to render any charts inside message bubble
  const parseAndRenderMessage = (messageText: string) => {
    // Regex to match our specialty chart format: [CHART_DATA: {...}]
    const chartRegex = /\[CHART_DATA:\s*(\{.*?\}|\[.*?\])\s*\]/g;
    const match = chartRegex.exec(messageText);

    // Cleaned text (removes chart notation from markdown renderer)
    const cleanedText = messageText.replace(chartRegex, '');

    let chartComponent = null;

    if (match && match[1]) {
      try {
        const parsedChart = JSON.parse(match[1]);
        const chartData = parsedChart.data;
        const chartTitle = parsedChart.title || 'Métrica de Análise';
        const dataKey = parsedChart.dataKey || 'value';

        chartComponent = (
          <div className="mt-4 bg-[#0a0d16] border border-white/5 p-4 rounded-2xl w-full max-w-xl">
            <h5 className="text-xs font-black tracking-widest text-[#50b0ff] uppercase italic mb-3 flex items-center gap-2">
              <TrendingUp className="w-3.5 h-3.5 text-[#50b0ff]" /> {chartTitle}
            </h5>
            <div className="h-56 w-full text-xs">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2c303d" />
                  <XAxis dataKey="name" stroke="#6b7280" strokeWidth={0} tickLine={false} />
                  <YAxis stroke="#6b7280" strokeWidth={0} tickLine={false} tickFormatter={(val) => `${val}%`} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#141822', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, color: 'white' }}
                    itemStyle={{ color: '#50b0ff', fontWeight: 'bold' }}
                    formatter={(val) => [`${val}%`, 'Taxa de Conclusão']}
                  />
                  <Bar dataKey={dataKey} radius={[6, 6, 0, 0]}>
                    {chartData.map((entry: any, index: number) => {
                      const percentage = entry.percentage ?? entry.value ?? 0;
                      let barColor = '#ef4444'; // Red
                      if (percentage >= 80) barColor = '#10b981'; // Green
                      else if (percentage >= 50) barColor = '#f59e0b'; // Amber
                      return <Cell key={`cell-${index}`} fill={barColor} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      } catch (err) {
        console.error('Error parsing inline chart JSON:', err);
      }
    }

    return (
      <div className="flex flex-col gap-1 w-full overflow-x-hidden">
        <div className="prose prose-invert prose-xs max-w-none prose-p:leading-relaxed prose-th:bg-white/5 prose-td:border-white/5 prose-th:p-2 prose-td:p-2 prose-tr:border-b prose-tr:border-white/5">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {cleanedText}
          </ReactMarkdown>
        </div>
        {chartComponent}
      </div>
    );
  };

  return (
    <MainLayout>
      <div className="flex flex-col h-[calc(100vh-140px)] min-h-[450px]">
        {/* Chat Header */}
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/5 mb-4 shrink-0">
          <div>
            <h2 className="text-3xl font-black tracking-tighter text-white uppercase italic leading-none mb-1">
              Assistente <span className="text-[#50b0ff]">AI</span> 🤖
            </h2>
            <p className="text-white/40 text-[10px] font-bold uppercase tracking-[0.2em]">O cérebro 5W2H e mentor operacional inteligente da empresa.</p>
          </div>
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              className="px-4 py-2 bg-white/5 hover:bg-rose-500/10 hover:text-rose-500 hover:border-rose-500/20 text-white/60 border border-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 transition-all"
              title="Limpar Conversa"
            >
              <Trash2 className="w-3.5 h-3.5" /> Limpar Histórico
            </button>
          )}
        </div>

        {/* Chat Canvas Section */}
        <div className="flex-1 bg-[#0f1115] border border-white/5 rounded-3xl overflow-hidden flex flex-col shadow-2xl relative">
          {/* Welcome Screen or Message list */}
          {messages.length === 0 ? (
            <div className="flex-1 overflow-y-auto p-6 md:p-12 flex flex-col justify-center max-w-4xl mx-auto w-full">
              <div className="text-center mb-10">
                <div className="w-16 h-16 bg-[#50b0ff]/10 border border-[#50b0ff]/20 text-[#50b0ff] rounded-2xl flex items-center justify-center mx-auto mb-4 animate-bounce">
                  <Bot className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-black text-white uppercase tracking-tight">Sou o <span className="text-[#50b0ff]">BOTAÇÃO AI</span></h3>
                <p className="text-white/40 text-sm mt-2 max-w-lg mx-auto">
                  Estou programado com toda a inteligência do sistema de gestão 5W2H, equipes e processos operacionais. Me mande fotos de anotações para plano de ação ou me peça tarefas livremente!
                </p>
              </div>

              {/* Suggestions Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {SUGGESTED_PROMPTS.map((prompt, index) => {
                  const PromptIcon = prompt.icon;
                  return (
                    <button
                      key={index}
                      onClick={() => handleSendMessage(prompt.text)}
                      className="bg-[#141822]/60 hover:bg-[#141822] border border-white/5 hover:border-[#50b0ff]/30 text-left p-4 rounded-2xl transition-all group relative overflow-hidden"
                    >
                      <div className="flex items-start gap-4">
                        <div className={cn("p-2.5 rounded-xl bg-white/5 border border-white/10 shrink-0", prompt.color)}>
                          <PromptIcon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0 pr-6">
                          <span className="text-[9px] font-black text-white/30 uppercase tracking-widest block mb-0.5">{prompt.category}</span>
                          <h4 className="text-xs font-black text-white group-hover:text-[#50b0ff] transition-colors uppercase truncate">{prompt.title}</h4>
                          <p className="text-[10px] text-white/50 line-clamp-2 mt-1 leading-relaxed font-semibold">{prompt.text}</p>
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-white/0 group-hover:text-[#50b0ff] absolute right-4 top-1/2 -translate-y-1/2 transition-all group-hover:translate-x-1" />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Historical Messages Container */
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {messages.map((message) => {
                const isBot = message.role === 'assistant';
                return (
                  <div
                    key={message.id}
                    className={cn(
                      "flex items-start gap-4 max-w-4xl",
                      isBot ? "mr-auto w-full" : "ml-auto flex-row-reverse"
                    )}
                  >
                    {/* Speaker Avatars */}
                    <div className={cn(
                      "w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border shadow-md",
                      isBot 
                        ? "bg-blue-600/10 border-blue-500/20 text-[#50b0ff]" 
                        : "bg-white/5 border-white/10 text-white/80"
                    )}>
                      {isBot ? <Bot className="w-5 h-5" /> : <User className="w-5 h-5" />}
                    </div>

                    {/* Speech Bubbles */}
                    <div className="flex flex-col gap-1 max-w-[85%]">
                      <div className={cn(
                        "rounded-2xl p-5 shadow-lg border text-sm leading-relaxed",
                        isBot 
                          ? "bg-[#141822] border-white/5 text-white/90" 
                          : "bg-blue-600/10 border-blue-600/20 text-blue-100"
                      )}>
                        {isBot ? (
                          parseAndRenderMessage(message.text)
                        ) : (
                          <div className="space-y-4">
                            <p className="whitespace-pre-wrap">{message.text}</p>
                            {message.attachedImages && message.attachedImages.length > 0 && (
                              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/5">
                                {message.attachedImages.map((src, i) => (
                                  <div key={i} className="relative w-16 h-16 rounded-lg overflow-hidden border border-white/10">
                                    <img src={src} alt="user uploaded evidence" className="w-full h-full object-cover" />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <span className={cn(
                        "text-[9px] text-white/30 uppercase tracking-widest px-2 font-mono mt-0.5",
                        isBot ? "text-left" : "text-right"
                      )}>
                        {message.timestamp.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* Bot thinking status animation bar */}
              {isLoading && (
                <div className="flex items-start gap-4 max-w-3xl mr-auto">
                  <div className="w-10 h-10 rounded-2xl bg-blue-600/10 border border-blue-500/20 text-[#50b0ff] flex items-center justify-center shrink-0 shadow-md">
                    <Sparkles className="w-5 h-5 animate-pulse" />
                  </div>
                  <div className="bg-[#141822] border border-white/5 rounded-2xl p-5 shadow-lg flex items-center gap-3">
                    <span className="text-xs font-bold text-white/60 lowercase italic tracking-wide">BOTAÇÃO está formulando resposta...</span>
                    <div className="flex gap-1">
                      <span className="w-1.5 h-1.5 bg-[#50b0ff] rounded-full animate-bounce duration-300" style={{ animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 bg-[#50b0ff] rounded-full animate-bounce duration-300" style={{ animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 bg-[#50b0ff] rounded-full animate-bounce duration-300" style={{ animationDelay: '300ms' }} />
                    </div>
                  </div>
                </div>
              )}

              {/* Server-side Error Display */}
              {errorMsg && (
                <div className="bg-rose-500/10 border border-rose-500/20 text-rose-500 rounded-2xl p-4 text-xs font-bold uppercase tracking-wider text-center max-w-xl mx-auto shadow-md">
                  ⚠️ {errorMsg}
                </div>
              )}

              <div ref={chatEndRef} />
            </div>
          )}

          {/* Chat Form Input Bottom Panel */}
          <div className="p-4 bg-[#0a0c10] border-t border-white/5 shrink-0 flex flex-col gap-3">
            {/* Queue files preview bar */}
            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 p-2 bg-[#10141b]/50 border border-white/5 rounded-2xl">
                {attachedFiles.map((file) => (
                  <div key={file.id} className="relative w-14 h-14 rounded-lg overflow-hidden border border-white/10 group">
                    <img src={file.data} alt="file preview" className="w-full h-full object-cover" />
                    <button
                      onClick={() => removeAttachedFile(file.id)}
                      className="absolute top-1 right-1 bg-black/60 hover:bg-rose-500 text-white rounded-full p-0.5 transition-colors"
                      title="Excluir arquivo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-3">
              {/* Hidden File Picker element */}
              <input 
                type="file" 
                multiple 
                accept="image/*"
                ref={fileInputRef} 
                onChange={handleFileChange}
                className="hidden" 
              />
              
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-11 h-11 rounded-2xl bg-[#10141b] hover:bg-[#141822] text-white/50 hover:text-[#50b0ff] border border-white/5 flex items-center justify-center shrink-0 transition-colors"
                title="Anexar fotos para plano de ação"
              >
                <ImageIcon className="w-5 h-5" />
              </button>

              <div className="flex-1 bg-[#10141b] border border-white/5 focus-within:border-[#50b0ff]/50 rounded-2xl overflow-hidden transition-all flex items-end pr-2 pl-4 py-2">
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Pergunte sobre planos de ação, mude turno (ex: altere fulano de turno), anexe fotos ou me peça relatórios..."
                  className="flex-1 bg-transparent text-white placeholder-white/20 text-sm focus:outline-none resize-none max-h-24 min-h-[40px] py-2 leading-relaxed"
                  rows={1}
                />
                <button
                  type="button"
                  onClick={() => handleSendMessage(input)}
                  disabled={(!input.trim() && attachedFiles.length === 0) || isLoading}
                  className={cn(
                    "w-10 h-10 rounded-xl items-center justify-center transition-all flex shrink-0",
                    (input.trim() || attachedFiles.length > 0) && !isLoading
                      ? "bg-blue-600 border border-blue-500/20 hover:scale-105 text-white font-bold"
                      : "bg-white/5 text-white/20 cursor-not-allowed"
                  )}
                >
                  <Send className="w-4.5 h-4.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
