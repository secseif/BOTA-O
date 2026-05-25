'use client';

import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { 
  Send, 
  Sparkles, 
  Trash2, 
  User, 
  Bot, 
  ArrowRight,
  ShieldAlert,
  TrendingUp,
  CalendarDays,
  X,
  MessageSquare,
  GripHorizontal
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string; // ISO string para facilitar serialização/desserialização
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
    category: 'Planejamento',
    title: 'Montar checklist de Operação',
    text: 'Monte uma lista prática de itens de verificação (checklist) para um operador da destilaria realizar em seu turno diário.',
    icon: CalendarDays,
    color: 'text-blue-500'
  }
];

// Função inteligente para dividir a resposta do assistente em balões menores e limpos
function splitBotMessage(text: string): string[] {
  if (!text) return [];
  if (text.length < 50) return [text];

  const result: string[] = [];
  const paragraphs = text.split(/\n\n+/);

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    const isSpecialBlock = 
      trimmed.includes('|') || 
      trimmed.includes('- ') || 
      trimmed.includes('* ') || 
      trimmed.includes('```') ||
      trimmed.startsWith('#') ||
      /^\d+\./.test(trimmed);

    if (isSpecialBlock) {
      result.push(trimmed);
    } else {
      const sentences = trimmed.split(/(?<=[.!?])\s+/);
      let currentGroup = '';

      for (const sentence of sentences) {
        const currentTrimmed = sentence.trim();
        if (!currentTrimmed) continue;

        if (!currentGroup) {
          currentGroup = currentTrimmed;
        } else {
          if (currentGroup.length + currentTrimmed.length < 180) {
            currentGroup += ' ' + currentTrimmed;
          } else {
            result.push(currentGroup);
            currentGroup = currentTrimmed;
          }
        }
      }
      if (currentGroup) {
        result.push(currentGroup);
      }
    }
  }

  return result.length > 0 ? result : [text];
}

export function FloatingChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Estados de posicionamento e arraste do botão flutuante
  const [btnPosition, setBtnPosition] = useState({ x: 0, y: 0 });
  const [isMounted, setIsMounted] = useState(false);
  const draggingBtnRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const startPosRef = useRef({ x: 0, y: 0 });

  // Estados de posicionamento e arraste da janela de chat
  const [chatPosition, setChatPosition] = useState({ x: 0, y: 0 });
  const draggingChatRef = useRef(false);
  const chatDragStartRef = useRef({ x: 0, y: 0 });
  const chatStartPosRef = useRef({ x: 0, y: 0 });

  // Sincronizar tamanho e inicializar posições no lado do cliente
  useEffect(() => {
    setIsMounted(true);
    setBtnPosition({
      x: window.innerWidth - 180,
      y: window.innerHeight - 90
    });
    setChatPosition({
      x: window.innerWidth - 550, // 520px de largura + deslocamento
      y: window.innerHeight - 830  // 720px de altura + deslocamento
    });

    const handleResize = () => {
      setBtnPosition(prev => {
        const x = Math.min(prev.x, window.innerWidth - 180);
        const y = Math.min(prev.y, window.innerHeight - 90);
        return { x: Math.max(16, x), y: Math.max(16, y) };
      });
      setChatPosition(prev => {
        const x = Math.min(prev.x, window.innerWidth - 540);
        const y = Math.min(prev.y, window.innerHeight - 760);
        return { x: Math.max(8, x), y: Math.max(8, y) };
      });
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Centralizar o chat em relação à nova abertura do botão
  useEffect(() => {
    if (isOpen && isMounted) {
      // Abre a janela de chat perfeitamente alinhada próxima ao botão
      const targetX = Math.max(16, Math.min(window.innerWidth - 540, btnPosition.x - 360));
      const targetY = Math.max(16, Math.min(window.innerHeight - 760, btnPosition.y - 740));
      setChatPosition({ x: targetX, y: targetY });
    }
  }, [isOpen]);

  // Carregar histórico de mensagens ao iniciar
  useEffect(() => {
    try {
      const savedMessages = localStorage.getItem('botacao_floating_chat_history');
      if (savedMessages) {
        setMessages(JSON.parse(savedMessages));
      }
    } catch (err) {
      console.error('Erro ao ler do localStorage:', err);
    }
  }, []);

  // Salvar no localStorage quando o histórico muda
  useEffect(() => {
    try {
      if (messages.length > 0) {
        localStorage.setItem('botacao_floating_chat_history', JSON.stringify(messages));
      }
    } catch (err) {
      console.error('Erro ao salvar no localStorage:', err);
    }
  }, [messages]);

  // Auto-scroll para nova mensagem
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [messages, isLoading, isOpen]);

  // Handlers para arrastar o botão flutuante (nacional e mobile seguro)
  const handleBtnPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingBtnRef.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    startPosRef.current = { ...btnPosition };
  };

  const handleBtnPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragStartRef.current.x === 0 && dragStartRef.current.y === 0) return;

    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      draggingBtnRef.current = true;
    }

    if (draggingBtnRef.current) {
      const newX = Math.max(16, Math.min(window.innerWidth - 180, startPosRef.current.x + dx));
      const newY = Math.max(16, Math.min(window.innerHeight - 90, startPosRef.current.y + dy));
      setBtnPosition({ x: newX, y: newY });
    }
  };

  const handleBtnPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    dragStartRef.current = { x: 0, y: 0 };
    
    if (!draggingBtnRef.current) {
      setIsOpen(prev => !prev);
    }
    draggingBtnRef.current = false;
  };

  // Handlers para arrastar a janela do chat flutuante
  const handleChatPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('textarea')) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    draggingChatRef.current = true;
    chatDragStartRef.current = { x: e.clientX, y: e.clientY };
    chatStartPosRef.current = { ...chatPosition };
  };

  const handleChatPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingChatRef.current) return;

    const dx = e.clientX - chatDragStartRef.current.x;
    const dy = e.clientY - chatDragStartRef.current.y;

    const newX = Math.max(8, Math.min(window.innerWidth - 530, chatStartPosRef.current.x + dx));
    const newY = Math.max(8, Math.min(window.innerHeight - 740, chatStartPosRef.current.y + dy));

    setChatPosition({ x: newX, y: newY });
  };

  const handleChatPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    draggingChatRef.current = false;
  };

  const handleSendMessage = async (rawText: string) => {
    const textToSend = rawText.trim();
    if (!textToSend || isLoading) return;

    setErrorMsg(null);
    setInput('');

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: textToSend,
      timestamp: new Date().toISOString()
    };

    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setIsLoading(true);

    const botMessageId = crypto.randomUUID();
    const botMessage: ChatMessage = {
      id: botMessageId,
      role: 'assistant',
      text: '',
      timestamp: new Date().toISOString()
    };

    setMessages(prev => [...prev, botMessage]);

    try {
      const historyToSend = updatedMessages.slice(-15).map(m => ({
        role: m.role,
        text: m.text
      }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: historyToSend })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Falha ao buscar resposta do modelo.');
      }

      if (!res.body) {
        throw new Error('Readable stream não suportado neste navegador.');
      }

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
      setMessages(prev => prev.filter(m => m.id !== botMessageId || m.text.length > 0));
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
      localStorage.removeItem('botacao_floating_chat_history');
    }
  };

  return (
    <>
      {/* Botão Flutuante AÇÃO com suporte a arraste via PointerEvents */}
      <button
        onPointerDown={handleBtnPointerDown}
        onPointerMove={handleBtnPointerMove}
        onPointerUp={handleBtnPointerUp}
        id="btn-flutuante-acao"
        className={cn(
          "fixed z-[60] flex items-center gap-2 px-6 py-4 rounded-full font-black text-white uppercase tracking-wider text-xs shadow-2xl transition-all duration-300 hover:scale-105 active:scale-95 group select-none cursor-grab active:cursor-grabbing touch-none",
          isOpen 
            ? "bg-rose-600 hover:bg-rose-700 shadow-rose-600/20" 
            : "bg-blue-600 hover:bg-blue-700 shadow-blue-600/30"
        )}
        style={isMounted ? {
          left: `${btnPosition.x}px`,
          top: `${btnPosition.y}px`
        } : {
          right: '24px',
          bottom: '24px'
        }}
      >
        {isOpen ? (
          <>
            <X className="w-4.5 h-4.5 group-hover:rotate-90 transition-transform duration-300 pointer-events-none" />
            <span className="pointer-events-none">Fechar</span>
          </>
        ) : (
          <>
            <Sparkles className="w-4.5 h-4.5 animate-pulse text-yellow-300 group-hover:scale-110 transition-transform pointer-events-none" />
            <span className="pointer-events-none">AÇÃO</span>
          </>
        )}
      </button>

      {/* Janela de Chat Flutuante */}
      {isOpen && (
        <div 
          id="chat-ia-flutuante"
          className="fixed w-[520px] max-w-[calc(100vw-2rem)] h-[720px] max-h-[calc(100vh-6rem)] bg-[#0f1115] border border-white/10 rounded-3xl overflow-hidden flex flex-col shadow-2xl z-[55] animate-fade-in select-none"
          style={isMounted ? {
            left: `${chatPosition.x}px`,
            top: `${chatPosition.y}px`
          } : {
            right: '24px',
            bottom: '96px'
          }}
        >
          {/* Header da Janela de Chat (Área Arrastável) */}
          <div 
            onPointerDown={handleChatPointerDown}
            onPointerMove={handleChatPointerMove}
            onPointerUp={handleChatPointerUp}
            className="flex items-center justify-between gap-4 p-5 border-b border-white/5 bg-[#141822]/40 shrink-0 cursor-grab active:cursor-grabbing touch-none"
          >
            <div className="flex items-center gap-3 pointer-events-none">
              <div className="w-9 h-9 bg-blue-500/10 border border-blue-500/20 text-blue-500 rounded-xl flex items-center justify-center">
                <Bot className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm font-black text-white uppercase tracking-tight leading-none mb-1">
                  BOTAÇÃO <span className="text-blue-500">AI</span> 🤖
                </h3>
                <p className="text-[9px] text-white/40 font-bold uppercase tracking-widest leading-none">Cérebro 5W2H Ativo</p>
              </div>
            </div>

            <div className="flex items-center gap-2 select-none">
              <GripHorizontal className="w-4 h-4 text-white/20 mr-1 hidden sm:block pointer-events-none" />
              {messages.length > 0 && (
                <button
                  onClick={clearChat}
                  className="p-2 hover:bg-rose-500/10 text-white/40 hover:text-rose-500 rounded-xl transition-all"
                  title="Limpar Conversa"
                >
                  <Trash2 className="w-4 h-4 pointer-events-none" />
                </button>
              )}
              <button
                onClick={() => setIsOpen(false)}
                className="p-2 hover:bg-white/5 text-white/40 hover:text-white rounded-xl transition-all"
                title="Minimizar"
              >
                <X className="w-4 h-4 pointer-events-none" />
              </button>
            </div>
          </div>

          {/* Área de Mensagens */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 select-text">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col justify-center max-w-sm mx-auto text-center py-6 select-none">
                <div className="w-14 h-14 bg-blue-500/10 border border-blue-500/20 text-blue-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <MessageSquare className="w-7 h-7" />
                </div>
                <h4 className="text-base font-black text-white uppercase tracking-tight">Assistente Operacional de IA</h4>
                <p className="text-white/40 text-xs mt-2 mb-6 font-semibold leading-relaxed">
                  Estou programado com todo o know-how do nosso sistema 5W2H e rotinas industriais. Como posso te auxiliar?
                </p>

                {/* Sugestões de Quick Prompt */}
                <div className="space-y-2 text-left">
                  {SUGGESTED_PROMPTS.map((prompt, index) => {
                    const Icon = prompt.icon;
                    return (
                      <button
                        key={index}
                        onClick={() => handleSendMessage(prompt.text)}
                        className="w-full bg-[#141822]/50 hover:bg-[#141822] border border-white/5 hover:border-blue-500/20 text-left p-3 rounded-xl transition-all group flex items-start gap-3 cursor-pointer"
                      >
                        <div className={cn("p-2 rounded-lg bg-white/5 shrink-0", prompt.color)}>
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <div className="flex-1 min-w-0 pr-4">
                          <span className="text-[8px] font-bold text-white/30 uppercase tracking-widest block leading-none mb-1">{prompt.category}</span>
                          <h5 className="text-[10px] font-bold text-white group-hover:text-blue-400 uppercase truncate leading-none">{prompt.title}</h5>
                        </div>
                        <ArrowRight className="w-3 h-3 text-white/0 group-hover:text-blue-500 shrink-0 self-center transition-all group-hover:translate-x-0.5" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              messages.map((message) => {
                const isBot = message.role === 'assistant';
                const dateObj = new Date(message.timestamp);
                const timeText = isNaN(dateObj.getTime()) 
                  ? '' 
                  : dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

                return (
                  <div
                    key={message.id}
                    className={cn(
                      "flex items-start gap-3 max-w-[90%]",
                      isBot ? "mr-auto" : "ml-auto flex-row-reverse"
                    )}
                  >
                    <div className={cn(
                      "w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border mt-1",
                      isBot 
                        ? "bg-blue-600/10 border-blue-500/20 text-blue-500" 
                        : "bg-white/5 border-white/10 text-white/80"
                    )}>
                      {isBot ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
                    </div>

                    <div className="flex flex-col gap-2 flex-1">
                      {isBot ? (
                        // Exibe as mensagens do assistente divididas em múltiplos balões refinados
                        splitBotMessage(message.text).map((segment, segIdx) => (
                          <div
                            key={`${message.id}-${segIdx}`}
                            className="rounded-2xl p-4 text-xs leading-relaxed border shadow-md bg-[#141822] border-white/5 text-white/95 animate-fade-in transition-all duration-300"
                          >
                            <div className="prose prose-invert prose-xs max-w-none prose-p:leading-relaxed text-xs">
                              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                {segment}
                              </ReactMarkdown>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="rounded-2xl p-4 text-xs leading-relaxed border shadow-md bg-blue-600/10 border-blue-600/20 text-blue-100">
                          <p className="whitespace-pre-wrap">{message.text}</p>
                        </div>
                      )}
                      
                      <span className={cn(
                        "text-[8px] text-white/30 px-1 font-mono mt-0.5 uppercase tracking-widest",
                        isBot ? "text-left" : "text-right"
                      )}>
                        {timeText}
                      </span>
                    </div>
                  </div>
                );
              })
            )}

            {/* Carregador de Resposta do Bot */}
            {isLoading && (
              <div className="flex items-start gap-3 max-w-[85%] mr-auto">
                <div className="w-8 h-8 rounded-xl bg-blue-600/10 border border-blue-500/20 text-blue-500 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 animate-spin text-blue-400" />
                </div>
                <div className="bg-[#141822] border border-white/5 rounded-2xl p-4 shadow-sm flex items-center gap-2">
                  <span className="text-[10px] text-white/50 italic font-semibold">Analisando...</span>
                  <div className="flex gap-0.5">
                    <span className="w-1 h-1 bg-blue-500 rounded-full animate-bounce duration-300" style={{ animationDelay: '0ms' }} />
                    <span className="w-1 h-1 bg-blue-500 rounded-full animate-bounce duration-300" style={{ animationDelay: '150ms' }} />
                    <span className="w-1 h-1 bg-blue-500 rounded-full animate-bounce duration-300" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}

            {/* Mensagem de Erro da API */}
            {errorMsg && (
              <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl p-3 text-[10px] font-bold uppercase tracking-wider text-center max-w-xs mx-auto shadow-sm">
                ⚠️ {errorMsg}
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Rodapé e Campo de Texto */}
          <div className="p-4 bg-[#0a0c10] border-t border-white/5 shrink-0 flex items-end gap-2 select-text">
            <div className="flex-1 bg-[#10141b] border border-white/5 focus-within:border-blue-500/40 rounded-xl overflow-hidden transition-all flex items-end pr-2 pl-3 py-1.5">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Pergunte ou comande a IA..."
                className="flex-1 bg-transparent text-white placeholder-white/20 text-xs focus:outline-none resize-none max-h-20 min-h-[32px] py-1 leading-normal"
                rows={1}
              />
              <button
                type="button"
                onClick={() => handleSendMessage(input)}
                disabled={!input.trim() || isLoading}
                className={cn(
                  "w-8 h-8 rounded-lg items-center justify-center transition-all flex shrink-0 cursor-pointer",
                  input.trim() && !isLoading
                    ? "bg-blue-600 border border-blue-500/20 hover:scale-105 text-white"
                    : "bg-white/5 text-white/20 cursor-not-allowed"
                )}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

