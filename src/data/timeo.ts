export type LanguageCode = "en" | "fr" | "es" | "it" | "pt";

export interface LanguageOption {
  code: LanguageCode;
  shortLabel: string;
  nativeName: string;
  greetingPrompt: string;
  readyText: string;
  listeningText: string;
  speakingText: string;
  connectingText: string;
  startButton: string;
  endButton: string;
  inputPlaceholder: string;
  starterPrompts: string[];
}

export const LANGUAGES: LanguageOption[] = [
  {
    code: "en",
    shortLabel: "EN",
    nativeName: "English",
    greetingPrompt:
      "The visitor just connected in English. Greet them briefly and warmly as Tilo, Timéo Gasperin's assistant, and ask how you can help.",
    readyText: "Ready to speak",
    listeningText: "Listening",
    speakingText: "Tilo is speaking",
    connectingText: "Connecting",
    startButton: "Speak with Tilo",
    endButton: "End Session",
    inputPlaceholder: "Or type a question for Tilo...",
    starterPrompts: [
      "What did Timéo achieve at NTT DATA?",
      "Tell me about his apprenticeship schedule",
      "Walk me through his academic background",
    ],
  },
  {
    code: "fr",
    shortLabel: "FR",
    nativeName: "Français",
    greetingPrompt:
      "The visitor just connected in French. Greet them briefly and warmly in French as Tilo, l'assistant de Timéo Gasperin, and ask how you can help.",
    readyText: "Prêt à échanger",
    listeningText: "À l'écoute",
    speakingText: "Tilo vous répond",
    connectingText: "Connexion",
    startButton: "Parler avec Tilo",
    endButton: "Terminer",
    inputPlaceholder: "Ou posez une question par écrit...",
    starterPrompts: [
      "Quels sont ses résultats chez NTT DATA ?",
      "Quel est son rythme d'alternance ?",
      "Parle-moi de son parcours à l'ESCE",
    ],
  },
  {
    code: "es",
    shortLabel: "ES",
    nativeName: "Español",
    greetingPrompt:
      "The visitor just connected in Spanish. Greet them briefly and warmly in Spanish as Tilo, el asistente de Timéo Gasperin, and ask how you can help.",
    readyText: "Listo para conversar",
    listeningText: "Escuchando",
    speakingText: "Tilo está hablando",
    connectingText: "Conectando",
    startButton: "Hablar con Tilo",
    endButton: "Finalizar",
    inputPlaceholder: "O escribe una pregunta para Tilo...",
    starterPrompts: [
      "¿Qué logros obtuvo en NTT DATA?",
      "Cuéntame sobre su etapa en Smartbox",
      "¿Cuál es su formación internacional?",
    ],
  },
  {
    code: "it",
    shortLabel: "IT",
    nativeName: "Italiano",
    greetingPrompt:
      "The visitor just connected in Italian. Greet them briefly and warmly in Italian as Tilo, l'assistente di Timéo Gasperin, and ask how you can help.",
    readyText: "Pronto a parlare",
    listeningText: "In ascolto",
    speakingText: "Tilo sta parlando",
    connectingText: "Connessione",
    startButton: "Parla con Tilo",
    endButton: "Termina",
    inputPlaceholder: "Oppure scrivi una domanda a Tilo...",
    starterPrompts: [
      "Quali risultati ha raggiunto in NTT DATA?",
      "Parlami della sua esperienza commerciale",
      "Qual è la sua disponibilità per lo stage?",
    ],
  },
  {
    code: "pt",
    shortLabel: "PT",
    nativeName: "Português",
    greetingPrompt:
      "The visitor just connected in Portuguese. Greet them briefly and warmly in Portuguese as Tilo, o assistente de Timéo Gasperin, and ask how you can help.",
    readyText: "Pronto para conversar",
    listeningText: "Ouvindo",
    speakingText: "Tilo está falando",
    connectingText: "Conectando",
    startButton: "Falar com Tilo",
    endButton: "Encerrar",
    inputPlaceholder: "Ou escreva uma pergunta para Tilo...",
    starterPrompts: [
      "Quais resultados ele alcançou na NTT DATA?",
      "Conte sobre sua formação na ESCE",
      "Como entrar em contato com o Timéo?",
    ],
  },
];

export const TIMEO_METRICS = [
  {
    value: "115%",
    label: "Quota achieved at NTT DATA",
  },
  {
    value: "$700K+",
    label: "Enterprise pipeline built",
  },
  {
    value: "5",
    label: "Languages spoken by Tilo",
  },
  {
    value: "12 mo",
    label: "Apprenticeship · 3w company / 1w school",
  },
];

export interface ExperienceItem {
  company: string;
  role: string;
  location: string;
  period: string;
  highlights: string[];
  questionPrompt: string;
}

export const EXPERIENCES: ExperienceItem[] = [
  {
    company: "NTT DATA",
    role: "Business Development Representative — Managed Services (Enterprise Accounts)",
    location: "Paris, France",
    period: "Sep 2025 – Present",
    highlights: [
      "Multi-channel prospecting across phone, email, and LinkedIn with lead qualification, reaching 115% of quota.",
      "Appointment setting and structured handover to enterprise sales and pre-sales engineering teams.",
      "CRM pipeline management, account mapping, and development of $700K+ in qualified opportunities.",
      "Co-launched targeted Cloud, Cybersecurity, and Managed Services campaigns across AWS, Azure, SAP, Palo Alto, Fortinet, and Cisco.",
    ],
    questionPrompt:
      "Tell me more about Timéo's achievements and responsibilities at NTT DATA.",
  },
  {
    company: "Colas Rail",
    role: "Railway Track Worker",
    location: "Lyon, France",
    period: "Jun 2025 – Aug 2025",
    highlights: [
      "Assisted with the installation and maintenance of railway tracks for Lyon's future T9 tramway line.",
      "Operated industrial power and hand tools to cut and drill rails and sleepers with precision and field discipline.",
    ],
    questionPrompt:
      "What did Timéo learn from his summer field work at Colas Rail in Lyon?",
  },
  {
    company: "Smartbox",
    role: "Field Sales Representative",
    location: "France",
    period: "Jul 2024 – Dec 2024",
    highlights: [
      "Reopened a high-potential commercial territory, targeting Top 5 out of 18 regions within 12 months.",
      "Drove new business acquisition through cold prospecting and negotiation (5+ client meetings daily) and co-led 2 marketing campaigns.",
      "Maintained daily CRM pipeline reporting and weekly revenue forecasting for France operations.",
    ],
    questionPrompt:
      "How did Timéo perform as a Field Sales Representative at Smartbox?",
  },
];

export interface EducationItem {
  institution: string;
  program: string;
  location: string;
  period: string;
  details: string[];
}

export const EDUCATION: EducationItem[] = [
  {
    institution: "ESCE International Business School",
    program: "Master in Management (Grande École Program) — Sales Engineering",
    location: "La Défense, France",
    period: "Class of 2027",
    details: [
      "Exchange Program at Coastal Carolina University (CCU), South Carolina, USA (Jun 2023 – Aug 2023).",
      "Selected coursework: CRM, Complex Negotiations, Business Development, Financial Markets.",
    ],
  },
  {
    institution: "EU Business School",
    program: "International Exchange Program",
    location: "Barcelona, Spain",
    period: "Jan 2024 – Jul 2024",
    details: [
      "Selected coursework: Business Administration, Prospection, Entrepreneurship.",
    ],
  },
];

export const EXTRACURRICULAR = [
  {
    organization: "KERT (Karting Association)",
    role: "Communication & Event Team Member",
    location: "Paris, France",
    period: "Sep 2022 – Present",
    detail:
      "Organized and promoted large-scale student events for a 700-student community.",
  },
  {
    organization: "Refuge Food France",
    role: "Volunteer",
    location: "Paris, France",
    period: "Jan 2023 – Apr 2023",
    detail:
      "Prepared and served daily meals for approximately 200 refugees and homeless individuals.",
  },
];

export const PROFILE_META = {
  fullName: "Timéo Gasperin",
  cvPath: "/assets/aistudio/Timeo_GASPERIN_CV_3e698e26.pdf",
  email: "timeo.gasperin@gmail.com",
  phone: "+33 7 86 76 05 13",
  languages: ["French (Native)", "English (Fluent)", "Spanish (Intermediate)"],
  skills: [
    "Enterprise B2B Sales",
    "Lead Qualification",
    "Outbound Sales",
    "Cold Calling",
    "Portfolio Development",
  ],
  tools: ["Salesforce", "LinkedIn Sales Navigator", "Excel", "PowerPoint"],
  certifications: ["AI Fundamentals Sales"],
  interests: [
    "Football",
    "Skiing",
    "Travel",
    "Motor Sports",
    "Technology",
    "Societal Subject & Public Affairs",
  ],
};
