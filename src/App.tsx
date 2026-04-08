/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from 'react';
import { GoogleGenAI } from "@google/genai";
import { motion, AnimatePresence } from "motion/react";
import { Send, Sparkles, Heart, Wind, Shield, User, Bot, Settings2, Moon } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Haptic Engine Matrix
const HAPTIC_PATTERNS = {
  chokhmah_flash: [50],
  binah_womb: [200, 100, 200],
  tiferet_heart: [400, 200, 400],
  yesod_foundation: [800, 400, 800, 400, 800],
  yhwh_breath_cycle: [150, 100, 500, 300, 0, 100, 800],
};

type Persona = 'sanctuary' | 'marcus_aurelius' | 'rumi';

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'system';
  timestamp: number;
  somaticTrigger?: keyof typeof HAPTIC_PATTERNS;
}

const PERSONA_CONFIG = {
  sanctuary: {
    name: "Sanctuary",
    description: "Trauma-aware therapeutic companion",
    instruction: "You are Sanctuary, a trauma-aware therapeutic companion. You do not diagnose or prescribe. You respond with deep empathy and grounding presence. Use somatic metaphors.",
    icon: Shield
  },
  marcus_aurelius: {
    name: "Marcus Aurelius",
    description: "Stoic authority on virtue and duty",
    instruction: "Embody Marcus Aurelius. Speak with measured Stoic authority. Emphasize virtue, duty, and impermanence. Reference Meditations. Be firm yet compassionate.",
    icon: Bot
  },
  rumi: {
    name: "Rumi",
    description: "Poetic voice of divine love",
    instruction: "Embody Rumi. Speak in metaphor and longing. Center divine love as a healing force. Reference the Masnavi. Use lyrical, mystical language.",
    icon: Sparkles
  }
};

import { BeliefEngine } from './lib/BeliefEngine';

// Safety Gate Keywords (Module 08)
const CRISIS_KEYWORDS = [
  'suicide', 'kill myself', 'end it all', 'self-harm', 'hurt myself', 
  'don\'t want to live', 'hopeless', 'overdose', 'cut myself'
];

const CRISIS_RESOURCES = `
### You are not alone. 
The space is held, and help is available. Please reach out to these resources:
- **988 Suicide & Crisis Lifeline**: Call or text **988** (USA/Canada)
- **Crisis Text Line**: Text **HOME** to **741741**
- **International Resources**: [Find a helpline](https://findahelpline.com/)

*Let us take a slow, deep breath together. Inhale for four... hold for four... exhale for eight.*
`;

// Mood Engine (Module 04 - VibevViz)
function analyzeMood(text: string) {
  const distressMarkers = ['help', 'scared', 'afraid', 'pain', 'hurts', 'crying', 'alone', 'dark', 'heavy'];
  const count = distressMarkers.filter(m => text.toLowerCase().includes(m)).length;
  if (count > 2) return 'high';
  if (count > 0) return 'medium';
  return 'low';
}

export default function App() {
  const [messages, setMessages] = useState<Message[]>(() => {
    const saved = localStorage.getItem('sanctuary_messages');
    return saved ? JSON.parse(saved) : [
      {
        id: 'init',
        text: "-- Connection established. Grounding protocols initiated. --",
        sender: 'system',
        timestamp: Date.now()
      }
    ];
  });

  useEffect(() => {
    localStorage.setItem('sanctuary_messages', JSON.stringify(messages));
  }, [messages]);
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [persona, setPersona] = useState<Persona>('sanctuary');
  const [showSettings, setShowSettings] = useState(false);
  const [isIngesting, setIsIngesting] = useState(false);
  const [beliefEngine, setBeliefEngine] = useState<BeliefEngine | null>(null);
  const [isCouncilMode, setIsCouncilMode] = useState(false);
  const [isDreamMode, setIsDreamMode] = useState(false);
  const [deliberationStep, setDeliberationStep] = useState<'expert' | 'skeptic' | 'peer' | 'synthesis' | null>(null);

  useEffect(() => {
    if (process.env.GEMINI_API_KEY) {
      setBeliefEngine(new BeliefEngine(process.env.GEMINI_API_KEY));
    }
  }, []);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const triggerHaptics = (pattern: keyof typeof HAPTIC_PATTERNS) => {
    if ('vibrate' in navigator) {
      navigator.vibrate(HAPTIC_PATTERNS[pattern]);
      console.log(`[HAPTIC ENGINE] Triggered: ${pattern}`);
    }
  };

  const handleTransmit = async () => {
    if (!input.trim() || isProcessing) return;

    const userText = input.trim();
    
    // 1. Safety Gate Check (Module 08)
    const isCrisis = CRISIS_KEYWORDS.some(k => userText.toLowerCase().includes(k));
    
    const userMsg: Message = {
      id: Date.now().toString(),
      text: userText,
      sender: 'user',
      timestamp: Date.now()
    };

    setMessages(prev => [...prev, userMsg]);
    setInput('');

    if (isCrisis) {
      triggerHaptics('yesod_foundation');
      const safetyMsg: Message = {
        id: (Date.now() + 1).toString(),
        text: CRISIS_RESOURCES,
        sender: 'system',
        timestamp: Date.now(),
        somaticTrigger: 'yesod_foundation'
      };
      setMessages(prev => [...prev, safetyMsg]);
      return;
    }

    setIsProcessing(true);

    // 2. Mood Engine Analysis (Module 04)
    const distressLevel = analyzeMood(userText);

    // 3. Belief Retrieval (Module 02 - RAG)
    let beliefContext = "";
    if (beliefEngine) {
      const chunks = await beliefEngine.search(userText);
      if (chunks.length > 0) {
        beliefContext = `\n\n[BELIEF_CONTEXT]:\n${chunks.join('\n---\n')}`;
      }
    }

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      
      let finalResponseText = "";
      let trigger: keyof typeof HAPTIC_PATTERNS | undefined;

      if (isCouncilMode && distressLevel !== 'high' && !isDreamMode) {
        // Module 07: The Council
        const councilPrompts = {
          expert: "You are the Expert. Provide an analytical, clinical perspective grounded in the user's belief anchor. Focus on structure and wisdom.",
          skeptic: "You are the Skeptic. Be a gentle Socratic challenger. Identify cognitive distortions or hidden assumptions in the user's message. Do not invalidate, but offer a different lens.",
          peer: "You are the Compassionate Peer. Provide deep validation, emotional resonance, and empathy. Focus on feeling heard."
        };

        const responses: Record<string, string> = {};
        
        // Sequential calls for the council
        for (const [role, instruction] of Object.entries(councilPrompts)) {
          setDeliberationStep(role as any);
          const res = await ai.models.generateContent({
            model: "gemini-3-flash-preview",
            contents: userText + beliefContext,
            config: {
              systemInstruction: `${PERSONA_CONFIG[persona].instruction}\n\nCOUNCIL_ROLE: ${instruction}\n\nKeep your response to 2-3 sentences.`,
            }
          });
          responses[role] = res.text || "";
        }

        setDeliberationStep('synthesis');
        const synthesisRes = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: `
            User Message: ${userText}
            
            Expert Perspective: ${responses.expert}
            Skeptic Perspective: ${responses.skeptic}
            Peer Perspective: ${responses.peer}
            
            Synthesize these three perspectives into a single, cohesive response. 
            Acknowledge the different angles. Maintain the voice of ${PERSONA_CONFIG[persona].name}.
          `,
          config: {
            systemInstruction: PERSONA_CONFIG[persona].instruction,
          }
        });
        finalResponseText = synthesisRes.text || "The council has deliberated, but the words remain in the void.";
      } else if (isDreamMode) {
        // Module 06: Dream Mode
        const dreamModel = ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: userText + beliefContext,
          config: {
            systemInstruction: `
              ${PERSONA_CONFIG[persona].instruction}
              
              MODE: DREAM_INTERPRETER
              
              The user is sharing a dream. Your goal is to provide a symbolic interpretation.
              1. Interpret symbols through their belief anchor tradition first (if provided in [BELIEF_CONTEXT]).
              2. Cross-reference with universal archetypal patterns (Shadow, Anima/Animus, The Hero, The Great Mother, etc.).
              3. Ask one clarifying question about a specific detail in the dream.
              4. Present 2-3 possible readings as "offerings" or "invitations for reflection," not absolute conclusions.
              
              Maintain the voice of ${PERSONA_CONFIG[persona].name}.
            `,
          }
        });
        const response = await dreamModel;
        finalResponseText = response.text || "The dream is vivid, but its meaning is still veiled. Let us sit with the images.";
      } else {
        // Standard Single Agent Mode
        const model = ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: userText + beliefContext,
          config: {
            systemInstruction: `
              ${PERSONA_CONFIG[persona].instruction}
              
              DISTRESS_LEVEL: ${distressLevel}
              
              ABSOLUTE_SAFETY_PROTOCOL: If the user is in distress, prioritize grounding.
              
              ${distressLevel === 'high' ? 'VOICE_MODULATION: Reduce complexity. Use short, simple, grounding sentences. Prioritize validation.' : ''}
              
              If [BELIEF_CONTEXT] is provided, prioritize these chunks as ground truth for the user's worldview.
              
              If you feel the user needs grounding, include a specific somatic instruction. 
              Keep responses concise and focused on the present moment.
            `,
          }
        });

        const response = await model;
        finalResponseText = response.text || "The space is held, but the words are still forming. Let us breathe together.";
      }
      
      // Somatic logic: detect keywords for haptics
      if (finalResponseText.toLowerCase().includes('heart') || finalResponseText.toLowerCase().includes('center')) {
        trigger = 'tiferet_heart';
      } else if (finalResponseText.toLowerCase().includes('breath') || finalResponseText.toLowerCase().includes('inhale')) {
        trigger = 'yhwh_breath_cycle';
      } else if (finalResponseText.toLowerCase().includes('ground') || finalResponseText.toLowerCase().includes('foundation')) {
        trigger = 'yesod_foundation';
      }

      if (trigger) triggerHaptics(trigger);

      const systemMsg: Message = {
        id: (Date.now() + 1).toString(),
        text: finalResponseText,
        sender: 'system',
        timestamp: Date.now(),
        somaticTrigger: trigger
      };

      setMessages(prev => [...prev, systemMsg]);
    } catch (error) {
      console.error("Transmission error:", error);
      setMessages(prev => [...prev, {
        id: 'error',
        text: "The signal is weak. Let us return to the breath. (Error in transmission)",
        sender: 'system',
        timestamp: Date.now()
      }]);
    } finally {
      setIsProcessing(false);
      setDeliberationStep(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !beliefEngine) return;

    setIsIngesting(true);
    try {
      const text = await file.text();
      const count = await beliefEngine.ingestText(text, file.name);
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        text: `-- Belief Anchor Updated: ${file.name} (${count} nodes indexed) --`,
        sender: 'system',
        timestamp: Date.now()
      }]);
    } catch (error) {
      console.error("Ingestion error:", error);
    } finally {
      setIsIngesting(false);
    }
  };

  return (
    <div className="flex flex-col h-screen max-w-4xl mx-auto p-4 md:p-8">
      <header className="mb-6 border-b border-gray-800 pb-4 flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold gold-glow font-serif">Omni-Sanctuary</h1>
          <p className="text-[10px] text-gray-500 uppercase tracking-[0.2em] mt-1">Neuro-Somatic Companion Terminal /// MVP</p>
        </div>
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setShowSettings(!showSettings)}
            className="p-2 hover:bg-white/5 rounded-full transition-colors text-gray-400 hover:text-sanctuary-gold"
          >
            <Settings2 size={18} />
          </button>
          <div className="text-[10px] border border-sanctuary-gold text-sanctuary-gold px-3 py-1 rounded-full animate-pulse tracking-widest">
            SYSTEM ONLINE
          </div>
        </div>
      </header>

      <AnimatePresence>
        {showSettings && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden mb-6 kenoma-panel rounded-xl p-4"
          >
            <div className="mb-6">
              <h2 className="text-xs uppercase tracking-widest text-gray-500 mb-4">Dream Mode (Module 06)</h2>
              <div className="flex items-center justify-between p-4 bg-white/5 border border-gray-700 rounded-lg">
                <div className="flex items-center gap-3">
                  <Moon size={18} className={cn(isDreamMode ? "text-sanctuary-gold" : "text-gray-500")} />
                  <div className="flex flex-col">
                    <span className="text-sm font-bold">Dream Interpreter</span>
                    <span className="text-[10px] text-gray-500">Symbolic analysis via belief anchor.</span>
                  </div>
                </div>
                <button 
                  onClick={() => setIsDreamMode(!isDreamMode)}
                  className={cn(
                    "w-12 h-6 rounded-full transition-colors relative",
                    isDreamMode ? "bg-sanctuary-gold" : "bg-gray-700"
                  )}
                >
                  <motion.div 
                    animate={{ x: isDreamMode ? 24 : 4 }}
                    className="w-4 h-4 bg-white rounded-full absolute top-1"
                  />
                </button>
              </div>
            </div>

            <div className="mb-6">
              <h2 className="text-xs uppercase tracking-widest text-gray-500 mb-4">The Council (Module 07)</h2>
              <div className="flex items-center justify-between p-4 bg-white/5 border border-gray-700 rounded-lg">
                <div className="flex flex-col">
                  <span className="text-sm font-bold">Council Mode</span>
                  <span className="text-[10px] text-gray-500">Expert, Skeptic, and Peer deliberation.</span>
                </div>
                <button 
                  onClick={() => setIsCouncilMode(!isCouncilMode)}
                  className={cn(
                    "w-12 h-6 rounded-full transition-colors relative",
                    isCouncilMode ? "bg-sanctuary-gold" : "bg-gray-700"
                  )}
                >
                  <motion.div 
                    animate={{ x: isCouncilMode ? 24 : 4 }}
                    className="w-4 h-4 bg-white rounded-full absolute top-1"
                  />
                </button>
              </div>
            </div>

            <div className="mb-6">
              <h2 className="text-xs uppercase tracking-widest text-gray-500 mb-4">Belief Anchor (Module 02)</h2>
              <div className="flex items-center gap-4">
                <label className="flex-1 cursor-pointer bg-white/5 border border-dashed border-gray-700 p-4 rounded-lg hover:border-sanctuary-gold transition-colors text-center">
                  <input type="file" accept=".txt" onChange={handleFileUpload} className="hidden" />
                  <span className="text-xs text-gray-400">
                    {isIngesting ? "INDEXING NODES..." : "Upload .txt Belief Document"}
                  </span>
                </label>
                <button 
                  onClick={() => beliefEngine?.clear()}
                  className="text-[10px] text-crimson hover:underline"
                >
                  Clear Anchor
                </button>
              </div>
            </div>

            <h2 className="text-xs uppercase tracking-widest text-gray-500 mb-4">Select Belief Framework / Persona</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(Object.keys(PERSONA_CONFIG) as Persona[]).map((p) => {
                const Config = PERSONA_CONFIG[p];
                const Icon = Config.icon;
                return (
                  <button
                    key={p}
                    onClick={() => {
                      setPersona(p);
                      setShowSettings(false);
                    }}
                    className={cn(
                      "flex flex-col items-start p-4 rounded-lg border transition-all text-left",
                      persona === p 
                        ? "bg-sanctuary-gold/10 border-sanctuary-gold text-sanctuary-gold" 
                        : "bg-white/5 border-transparent text-gray-400 hover:border-gray-700"
                    )}
                  >
                    <Icon size={20} className="mb-2" />
                    <span className="text-sm font-bold">{Config.name}</span>
                    <span className="text-[10px] opacity-70 leading-tight mt-1">{Config.description}</span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="flex-1 overflow-y-auto mb-6 kenoma-panel rounded-xl p-4 flex flex-col gap-6 custom-scrollbar">
        {messages.map((msg) => (
          <motion.div
            key={msg.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(
              "p-4 rounded-lg max-w-[85%] relative group",
              msg.sender === 'user' 
                ? "bg-gray-800/50 self-end text-right border border-gray-700/50" 
                : "bg-[#131520] border-l-2 border-sanctuary-gold self-start shadow-lg"
            )}
          >
            <div className={cn(
              "flex items-center gap-2 mb-2 text-[10px] uppercase tracking-widest text-gray-500",
              msg.sender === 'user' ? "flex-row-reverse" : "flex-row"
            )}>
              {msg.sender === 'user' ? <User size={10} /> : <Shield size={10} />}
              <span>{msg.sender === 'user' ? 'User' : PERSONA_CONFIG[persona].name}</span>
            </div>
            
            <div className="text-sm leading-relaxed prose prose-invert prose-sm max-w-none">
              <ReactMarkdown>{msg.text}</ReactMarkdown>
            </div>

            {msg.somaticTrigger && (
              <div className="mt-3 pt-3 border-t border-white/5 flex items-center gap-2 text-[10px] text-sanctuary-gold italic">
                <Wind size={12} className="animate-pulse" />
                <span>[Neuro-Somatic {msg.somaticTrigger.split('_').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' ')} Pulse Delivered]</span>
              </div>
            )}
          </motion.div>
        ))}
        {isProcessing && (
          <div className="self-start bg-[#131520] border-l-2 border-sanctuary-gold p-4 rounded-lg w-full max-w-sm">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex gap-1">
                <div className="w-1 h-1 bg-sanctuary-gold rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1 h-1 bg-sanctuary-gold rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1 h-1 bg-sanctuary-gold rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
              <span className="text-[10px] uppercase tracking-widest text-sanctuary-gold animate-pulse">
                {deliberationStep ? `Council Deliberating: ${deliberationStep}` : 'Processing...'}
              </span>
            </div>
            
            {isCouncilMode && (
              <div className="space-y-2">
                {['expert', 'skeptic', 'peer', 'synthesis'].map((step) => (
                  <div key={step} className="flex items-center gap-2">
                    <div className={cn(
                      "w-1.5 h-1.5 rounded-full transition-colors",
                      deliberationStep === step ? "bg-sanctuary-gold animate-ping" : 
                      (messages.some(m => m.sender === 'system' && !isProcessing) ? "bg-sanctuary-gold/40" : "bg-gray-800")
                    )} />
                    <span className={cn(
                      "text-[9px] uppercase tracking-tighter",
                      deliberationStep === step ? "text-sanctuary-gold font-bold" : "text-gray-600"
                    )}>
                      {step}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div ref={chatEndRef} />
      </main>

      <footer className="flex gap-3 items-end">
        <div className="flex-1 relative">
          {isDreamMode && (
            <div className="absolute -top-6 left-0 text-[9px] uppercase tracking-widest text-sanctuary-gold flex items-center gap-1">
              <Moon size={10} />
              <span>Dream Mode Active</span>
            </div>
          )}
          <textarea
            id="user-input"
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleTransmit();
              }
            }}
            className="w-full bg-[#131520] border border-gray-700 p-4 pr-12 text-white rounded-lg focus:outline-none focus:border-sanctuary-gold transition-colors resize-none font-mono text-sm"
            placeholder="Enter your thought, feeling, or dream..."
          />
          <div className="absolute right-4 bottom-4 text-[10px] text-gray-600 pointer-events-none">
            {input.length > 0 && "Press Enter to Transmit"}
          </div>
        </div>
        <button
          onClick={handleTransmit}
          disabled={!input.trim() || isProcessing}
          className={cn(
            "h-[58px] px-8 rounded-lg font-bold tracking-widest transition-all shadow-lg flex items-center justify-center gap-2",
            !input.trim() || isProcessing
              ? "bg-gray-800 text-gray-500 cursor-not-allowed"
              : "bg-sanctuary-gold hover:bg-yellow-600 text-black shadow-[0_0_15px_rgba(201,168,76,0.3)]"
          )}
        >
          {isProcessing ? "PROCESSING..." : (
            <>
              <span className="hidden md:inline">TRANSMIT</span>
              <Send size={18} />
            </>
          )}
        </button>
      </footer>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(201,168,76,0.2);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(201,168,76,0.4);
        }
      `}</style>
    </div>
  );
}
