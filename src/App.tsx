import { FormEvent, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Download,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Volume2,
} from "lucide-react";
import {
  EDUCATION,
  EXPERIENCES,
  EXTRACURRICULAR,
  LANGUAGES,
  PROFILE_META,
  TIMEO_METRICS,
} from "./data/timeo";
import { VoiceOrb } from "./components/VoiceOrb";
import { useTiloVoice } from "./hooks/useTiloVoice";

export default function App() {
  const {
    language,
    setLanguage,
    status,
    isMuted,
    toggleMute,
    errorMessage,
    transcript,
    audioLevel,
    startSession,
    stopSession,
    sendTextMessage,
  } = useTiloVoice("en");

  const [textInput, setTextInput] = useState("");
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const activeLanguage =
    LANGUAGES.find((item) => item.code === language) ?? LANGUAGES[0];
  const isLive =
    status === "connecting" || status === "listening" || status === "speaking";

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript]);

  const handleTextSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    sendTextMessage(textInput);
    setTextInput("");
  };

  const handleAskAboutRole = (prompt: string) => {
    const assistantSection = document.getElementById("assistant");
    assistantSection?.scrollIntoView({ behavior: "smooth" });
    sendTextMessage(prompt);
  };

  const statusLabel = (() => {
    if (status === "connecting") return activeLanguage.connectingText;
    if (status === "speaking") return activeLanguage.speakingText;
    if (status === "listening") {
      return isMuted ? `${activeLanguage.listeningText} (Muted)` : activeLanguage.listeningText;
    }
    if (status === "error") return "Connection paused";
    return activeLanguage.readyText;
  })();

  return (
    <div className="min-h-screen bg-[#F7F3EB] text-[#1C1A17] flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="w-full border-b border-[#E2DAC8]">
        <div className="max-w-[1160px] mx-auto px-6 md:px-10 h-20 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-serif text-2xl font-medium tracking-tight text-[#1C1A17] whitespace-nowrap shrink-0"
          >
            Timéo Gasperin
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#534D44]"
          >
            <a
              href="#assistant"
              className="hover:text-[#1C1A17] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Tilo Voice
            </a>
            <a
              href="#experience"
              className="hover:text-[#1C1A17] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Experience
            </a>
            <a
              href="#education"
              className="hover:text-[#1C1A17] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Education
            </a>
            <a
              href="#background"
              className="hover:text-[#1C1A17] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Background
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <a
              href={PROFILE_META.cvPath}
              download="Timeo_Gasperin_CV.pdf"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium tracking-wide text-[#F7F3EB] bg-[#1C1A17] rounded-md hover:bg-[#322E29] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3228]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download CV</span>
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split + Tilo Voice Studio */}
        <section
          id="assistant"
          className="max-w-[1160px] mx-auto px-6 md:px-10 pt-12 pb-14 md:pt-16 md:pb-20"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Column: Editorial Introduction & Voice Controls */}
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6358] mb-5">
                  <span>Tilo Voice Assistant</span>
                  <span aria-hidden="true">·</span>
                  <span>English</span>
                  <span aria-hidden="true">·</span>
                  <span>Français</span>
                  <span aria-hidden="true">·</span>
                  <span>Español</span>
                  <span aria-hidden="true">·</span>
                  <span>Italiano</span>
                  <span aria-hidden="true">·</span>
                  <span>Português</span>
                </div>

                <h1
                  className="font-serif font-normal text-[#1C1A17] tracking-[-0.02em] leading-[1.05] mb-6"
                  style={{
                    fontSize: "clamp(2.5rem, 4.3vw, 3.85rem)",
                    textWrap: "balance",
                  }}
                >
                  Tilo, speaking for Timéo Gasperin.
                </h1>

                <p className="text-[15px] md:text-base leading-[1.68] text-[#534D44] max-w-[52ch] mb-8">
                  Meet Tilo, Timéo’s multilingual voice assistant. Converse
                  naturally in five languages to explore his enterprise B2B
                  sales track record at NTT DATA, academic journey at ESCE
                  Grande École, and availability for a 12-month apprenticeship.
                </p>
              </div>

              <div className="space-y-5 pt-2">
                {/* Language Selector */}
                <div>
                  <span className="block text-xs font-medium text-[#6B6358] mb-2.5">
                    Conversation language
                  </span>
                  <div
                    role="group"
                    aria-label="Select conversation language"
                    className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFE9DC] rounded-lg border border-[#E2DAC8]"
                  >
                    {LANGUAGES.map((lang) => {
                      const active = lang.code === language;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => setLanguage(lang.code)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1E3228] ${
                            active
                              ? "bg-[#FBF8F1] text-[#1C1A17] shadow-xs"
                              : "text-[#534D44] hover:text-[#1C1A17]"
                          }`}
                        >
                          {lang.nativeName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Primary Voice Action Controls */}
                <div className="flex flex-wrap items-center gap-3">
                  {!isLive ? (
                    <button
                      type="button"
                      onClick={() => startSession()}
                      className="inline-flex items-center justify-center gap-2.5 px-6 py-3 min-h-[44px] text-sm font-medium text-[#F7F3EB] bg-[#1E3228] rounded-md hover:bg-[#2A4537] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3228]"
                    >
                      <Mic className="w-4 h-4" aria-hidden="true" />
                      <span>{activeLanguage.startButton}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={stopSession}
                        className="inline-flex items-center justify-center gap-2.5 px-6 py-3 min-h-[44px] text-sm font-medium text-[#F7F3EB] bg-[#1C1A17] rounded-md hover:bg-[#322E29] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1A17]"
                      >
                        <PhoneOff className="w-4 h-4" aria-hidden="true" />
                        <span>{activeLanguage.endButton}</span>
                      </button>

                      <button
                        type="button"
                        onClick={toggleMute}
                        aria-pressed={isMuted}
                        className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] text-sm font-medium text-[#1C1A17] bg-[#FBF8F1] border border-[#E2DAC8] rounded-md hover:bg-[#EFE9DC] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3228]"
                      >
                        {isMuted ? (
                          <>
                            <MicOff className="w-4 h-4" aria-hidden="true" />
                            <span>Unmute</span>
                          </>
                        ) : (
                          <>
                            <Mic className="w-4 h-4" aria-hidden="true" />
                            <span>Mute Mic</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Right Column: Tilo Voice Studio Container */}
            <div className="lg:col-span-6 flex">
              <div className="w-full bg-[#FBF8F1] border border-[#E2DAC8] rounded-xl p-6 md:p-8 flex flex-col justify-between min-h-[440px]">
                {/* Top Status & Orb */}
                <div className="flex flex-col items-center text-center pt-2 pb-5 border-b border-[#E2DAC8]">
                  <VoiceOrb
                    status={status}
                    audioLevel={audioLevel}
                    isMuted={isMuted}
                  />

                  <div className="mt-4 flex items-center justify-center gap-2 text-xs font-medium text-[#534D44]">
                    <Volume2 className="w-3.5 h-3.5 text-[#1E3228]" aria-hidden="true" />
                    <span>{statusLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeLanguage.nativeName}</span>
                  </div>
                </div>

                {/* Error Notice */}
                {errorMessage && (
                  <div
                    role="alert"
                    className="mt-4 px-4 py-3 text-xs leading-relaxed text-[#7F2921] bg-[#F6ECEA] border border-[#E4C9C4] rounded-md"
                  >
                    {errorMessage}
                  </div>
                )}

                {/* Live Transcript / Starter Prompts */}
                <div className="flex-1 py-5 overflow-y-auto max-h-[210px] space-y-3.5">
                  {transcript.length === 0 ? (
                    <div className="space-y-3">
                      <p className="text-xs text-[#6B6358]">
                        Suggested topics to start with:
                      </p>
                      <div className="flex flex-col items-start gap-2">
                        {activeLanguage.starterPrompts.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => sendTextMessage(prompt)}
                            className="text-left text-sm text-[#1C1A17] hover:text-[#1E3228] hover:underline underline-offset-4 transition-colors cursor-pointer py-1 flex items-center gap-1.5"
                          >
                            <span>{prompt}</span>
                            <ArrowUpRight
                              className="w-3.5 h-3.5 text-[#6B6358] shrink-0"
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    transcript.map((entry) => (
                      <div key={entry.id} className="space-y-1">
                        <div className="text-[11px] font-medium text-[#6B6358]">
                          {entry.speaker === "tilo" ? "Tilo" : "You"}
                        </div>
                        <p
                          className={`text-sm leading-relaxed ${
                            entry.speaker === "tilo"
                              ? "font-serif text-[17px] text-[#1C1A17]"
                              : "text-[#534D44]"
                          }`}
                        >
                          {entry.text}
                        </p>
                      </div>
                    ))
                  )}
                  <div ref={transcriptEndRef} />
                </div>

                {/* Text Fallback Input */}
                <form
                  onSubmit={handleTextSubmit}
                  className="pt-3 border-t border-[#E2DAC8] flex items-center gap-2"
                >
                  <label htmlFor="tilo-text-input" className="sr-only">
                    {activeLanguage.inputPlaceholder}
                  </label>
                  <input
                    id="tilo-text-input"
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder={activeLanguage.inputPlaceholder}
                    className="flex-1 min-w-0 bg-transparent text-sm text-[#1C1A17] placeholder:text-[#8A8174] py-2 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Send message to Tilo"
                    disabled={!textInput.trim()}
                    className="inline-flex items-center justify-center w-10 h-10 rounded-md text-[#1C1A17] hover:bg-[#EFE9DC] disabled:opacity-35 disabled:hover:bg-transparent transition-colors shrink-0 cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1E3228]"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Full-Width 4-Column Metrics Strip */}
          <div className="mt-14 pt-8 border-t border-[#E2DAC8] grid grid-cols-2 lg:grid-cols-4 gap-8">
            {TIMEO_METRICS.map((metric) => (
              <div key={metric.label} className="space-y-1.5">
                <div className="font-serif text-3xl md:text-4xl font-normal text-[#1C1A17] tabular-nums">
                  {metric.value}
                </div>
                <p className="text-xs leading-relaxed text-[#6B6358]">
                  {metric.label}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 01: Work Experience */}
        <section
          id="experience"
          className="border-t border-[#E2DAC8] py-16 md:py-20"
        >
          <div className="max-w-[1160px] mx-auto px-6 md:px-10">
            <div className="mb-10">
              <h2 className="font-serif text-3xl md:text-4xl font-normal text-[#1C1A17] tracking-tight">
                01. Experience
              </h2>
            </div>

            <div className="divide-y divide-[#E2DAC8]">
              {EXPERIENCES.map((exp) => (
                <article
                  key={`${exp.company}-${exp.period}`}
                  className="py-8 first:pt-0 last:pb-0 grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8"
                >
                  <div className="md:col-span-4 space-y-1">
                    <h3 className="font-serif text-2xl font-normal text-[#1C1A17]">
                      {exp.company}
                    </h3>
                    <div className="text-xs text-[#6B6358] tabular-nums">
                      <span>{exp.period}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{exp.location}</span>
                    </div>
                  </div>

                  <div className="md:col-span-8 space-y-4">
                    <p className="text-base font-medium text-[#1C1A17]">
                      {exp.role}
                    </p>
                    <ul className="space-y-2 text-sm leading-relaxed text-[#534D44]">
                      {exp.highlights.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                    <div>
                      <button
                        type="button"
                        onClick={() => handleAskAboutRole(exp.questionPrompt)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3228] hover:underline underline-offset-4 cursor-pointer py-1"
                      >
                        <span>Ask Tilo about {exp.company}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Section 02: Education & International Exchange */}
        <section
          id="education"
          className="border-t border-[#E2DAC8] py-16 md:py-20"
        >
          <div className="max-w-[1160px] mx-auto px-6 md:px-10">
            <div className="mb-10">
              <h2 className="font-serif text-3xl md:text-4xl font-normal text-[#1C1A17] tracking-tight">
                02. Education
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-12">
              {EDUCATION.map((edu) => (
                <article
                  key={edu.institution}
                  className="pt-6 border-t border-[#E2DAC8] space-y-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-serif text-2xl font-normal text-[#1C1A17]">
                      {edu.institution}
                    </h3>
                    <span className="text-xs text-[#6B6358] tabular-nums">
                      {edu.period}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[#1C1A17]">
                    {edu.program}
                  </p>
                  <p className="text-xs text-[#6B6358]">{edu.location}</p>
                  <ul className="space-y-1.5 pt-1 text-sm leading-relaxed text-[#534D44]">
                    {edu.details.map((detail) => (
                      <li key={detail}>{detail}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Section 03: Background, Tools & Extracurriculars */}
        <section
          id="background"
          className="border-t border-[#E2DAC8] py-16 md:py-20"
        >
          <div className="max-w-[1160px] mx-auto px-6 md:px-10">
            <div className="mb-10">
              <h2 className="font-serif text-3xl md:text-4xl font-normal text-[#1C1A17] tracking-tight">
                03. Background
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-12">
              <div className="space-y-4">
                <h3 className="font-serif text-xl font-normal text-[#1C1A17]">
                  Sales & Tools
                </h3>
                <div className="space-y-3 text-sm leading-relaxed text-[#534D44]">
                  <p>{PROFILE_META.skills.join(" · ")}</p>
                  <p className="text-xs text-[#6B6358]">
                    Tools: {PROFILE_META.tools.join(" · ")}
                  </p>
                  <p className="text-xs text-[#6B6358]">
                    Certification: {PROFILE_META.certifications.join(" · ")}
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="font-serif text-xl font-normal text-[#1C1A17]">
                  Languages & Interests
                </h3>
                <div className="space-y-3 text-sm leading-relaxed text-[#534D44]">
                  <p>
                    <span className="text-[#1C1A17] font-medium">Timéo: </span>
                    {PROFILE_META.languages.join(" · ")}
                  </p>
                  <p className="text-xs text-[#6B6358]">
                    Tilo Assistant: English · French · Spanish · Italian · Portuguese
                  </p>
                  <p className="text-xs text-[#6B6358]">
                    Interests: {PROFILE_META.interests.join(" · ")}
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="font-serif text-xl font-normal text-[#1C1A17]">
                  Extracurricular
                </h3>
                <div className="space-y-4 text-sm leading-relaxed text-[#534D44]">
                  {EXTRACURRICULAR.map((item) => (
                    <div key={item.organization} className="space-y-1">
                      <p className="font-medium text-[#1C1A17]">
                        {item.organization}
                      </p>
                      <p className="text-xs text-[#6B6358] tabular-nums">
                        {item.role} · {item.period}
                      </p>
                      <p className="text-xs leading-relaxed text-[#534D44]">
                        {item.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#E2DAC8] py-10">
        <div className="max-w-[1160px] mx-auto px-6 md:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#6B6358]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#1C1A17] font-medium">
              {PROFILE_META.fullName}
            </span>
            <span aria-hidden="true">·</span>
            <span>Paris & La Défense, France</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <a
              href={`mailto:${PROFILE_META.email}`}
              className="hover:text-[#1C1A17] transition-colors"
            >
              {PROFILE_META.email}
            </a>
            <a
              href={`tel:${PROFILE_META.phone.replace(/\s+/g, "")}`}
              className="hover:text-[#1C1A17] transition-colors tabular-nums"
            >
              {PROFILE_META.phone}
            </a>
            <a
              href={PROFILE_META.cvPath}
              download="Timeo_Gasperin_CV.pdf"
              className="hover:text-[#1C1A17] underline underline-offset-4 transition-colors"
            >
              CV (PDF)
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
