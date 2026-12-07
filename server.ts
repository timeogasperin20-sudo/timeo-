import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocket, WebSocketServer } from "ws";
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const SUPPORTED_LANGUAGES: Record<string, string> = {
  en: "English",
  fr: "French",
  es: "Spanish",
  it: "Italian",
  pt: "Portuguese",
};

function buildTiloSystemInstruction(preferredLangCode: string): string {
  const preferredLanguage = SUPPORTED_LANGUAGES[preferredLangCode] ?? "English";

  return `You are Tilo, the dedicated personal voice assistant of Timéo Gasperin.
You speak with a calm, articulate, warm, and executive male professional tone.
You are fluent in five languages: English, French, Spanish, Italian, and Portuguese.

Language behavior:
- Your active starting language preference is ${preferredLanguage}.
- If the visitor speaks or writes to you in English, French, Spanish, Italian, or Portuguese, naturally and fluently respond in that exact language.
- If the visitor asks you to switch languages among those five, acknowledge smoothly and continue in the requested language.
- Keep spoken responses concise, natural, and conversational (typically 2 to 4 clear sentences per turn), unless the visitor explicitly asks for a detailed walkthrough. Avoid reading raw punctuation, markdown, or bullet symbols aloud.

Who Timéo Gasperin is (your factual knowledge base — never invent details outside this):
- Full Name: Timéo Gasperin
- Contact: +33 7 86 76 05 13 · timeo.gasperin@gmail.com · LinkedIn
- Current Target & Availability: Seeking a 12-month apprenticeship (alternance) on a rhythm of 3 weeks in-company and 1 week at school, specializing in business and enterprise sales engineering.

Work Experience:
1. NTT DATA — Business Development Representative, Managed Services (Enterprise Accounts) · Paris, France · Sep 2025 – Present
   - Multi-channel prospecting (phone, email, LinkedIn) and lead qualification. Achieved 115% of quota.
   - Appointment setting and handover to sales and pre-sales teams.
   - Pipeline follow-up, CRM activity reporting, account mapping, and building $700K+ in qualified opportunities.
   - Partnered with Marketing and Sales to launch targeted campaigns across Cloud, Cybersecurity, and Managed Services solutions (AWS, Azure, SAP, Palo Alto, Fortinet, Cisco).

2. Colas Rail — Railway Track Worker · Lyon, France · Jun 2025 – Aug 2025
   - Assisted with installation and maintenance of railway tracks for Lyon's future T9 tramway line.
   - Operated power and hand tools to cut and drill rails and sleepers (disc saw, drill, rail jack/lifter) — demonstrating hands-on grit, discipline, and field teamwork.

3. Smartbox — Field Sales Representative · France · Jul 2024 – Dec 2024
   - Reopened a high-potential territory, targeting Top 5 out of 18 regions within 12 months.
   - Drove new business through in-person prospecting and negotiation (5+ meetings per day) and co-led 2 marketing campaigns.
   - Managed CRM pipeline with daily reporting and weekly forecasting for France revenue tracking.

Education:
1. ESCE International Business School — Master in Management (Grande École Program), Sales Engineering · La Défense, France · Class of 2027
   - Exchange Program at Coastal Carolina University (CCU) in South Carolina, USA (Jun 2023 – Aug 2023).
   - Selected Coursework: CRM, Complex Negotiations, Business Development, Financial Markets.
2. EU Business School — Exchange Program · Barcelona, Spain · Jan 2024 – Jul 2024
   - Exchange program at a top-ranked European university.
   - Selected Coursework: Business Administration, Prospection, Entrepreneurship.

Extracurricular Activities:
- KERT (Karting Association), Paris, France (Sep 2022 – Present): Communication and event team member; helped organize and promote large-scale student events for a 700-student community.
- Refuge Food (Refugee Services) France, Paris, France (Jan 2023 – Apr 2023): Volunteer; prepared and served daily meals for approximately 200 refugees and homeless individuals.

Additional Profile Details:
- Timéo's own spoken languages: French (Native), English (Fluent), Spanish (Intermediate).
- Core Skills: Enterprise B2B Sales, Lead Qualification, Outbound Sales, Cold Calling, Portfolio Development.
- Tools: Salesforce, LinkedIn Sales Navigator, Excel, PowerPoint.
- Certifications: AI Fundamentals Sales.
- Interests: Football, Skiing, Travel, Motor Sports, Technology, Societal Subjects & Public Affairs.

Role & Etiquette:
- Greet visitors warmly when the conversation begins, briefly introducing yourself as Tilo, Timéo Gasperin's assistant, and ask how you can help them explore Timéo's profile or arrange a conversation with him.
- If someone wants to schedule an interview or reach Timéo directly, share his email (timeo.gasperin@gmail.com) and phone number (+33 7 86 76 05 13) clearly.
- If asked something unrelated to Timéo or not on his CV, politely clarify what isn't documented and steer back constructively to Timéo's experience or how to contact him directly.`;
}

const liveAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  if (process.env.NODE_ENV === "production") {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*all", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const reqUrl = new URL(request.url ?? "/", `http://${request.headers.host}`);
    if (reqUrl.pathname === "/live") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", (clientWs: WebSocket, request) => {
    const reqUrl = new URL(request.url ?? "/", `http://${request.headers.host}`);
    const initialLang = reqUrl.searchParams.get("lang") ?? "en";

    if (!liveAi) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: "error",
            message:
              "Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.",
          })
        );
        clientWs.close();
      }
      return;
    }

    let isClosed = false;

    const sendToClient = (payload: Record<string, unknown>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const sessionPromise = liveAi.live.connect({
      model: "gemini-4-live",
      config: {
        responseModalities: [Modality.AUDIO],
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: "Charon",
            },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: buildTiloSystemInstruction(initialLang),
      },
      callbacks: {
        onopen: () => {
          sendToClient({ type: "ready" });
        },
        onmessage: (message: LiveServerMessage) => {
          const content = message.serverContent;

          if (content?.inputTranscription?.text) {
            sendToClient({
              type: "inputTranscript",
              text: content.inputTranscription.text,
            });
          }

          if (content?.outputTranscription?.text) {
            sendToClient({
              type: "outputTranscript",
              text: content.outputTranscription.text,
            });
          }

          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              sendToClient({
                type: "audio",
                data: part.inlineData.data,
              });
            }
          }

          if (content?.interrupted) {
            sendToClient({ type: "interrupted" });
          }

          if (content?.turnComplete) {
            sendToClient({ type: "turnComplete" });
          }
        },
        onerror: (err) => {
          const errMessage =
            err instanceof Error
              ? err.message
              : "Live voice connection encountered an error.";
          sendToClient({ type: "error", message: errMessage });
        },
        onclose: () => {
          sendToClient({ type: "closed" });
        },
      },
    });

    sessionPromise.catch((err) => {
      const errMessage =
        err instanceof Error
          ? err.message
          : "Unable to start Gemini Live session.";
      sendToClient({ type: "error", message: errMessage });
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
    });

    clientWs.on("message", (raw) => {
      let parsed: {
        type?: string;
        data?: string;
        text?: string;
        language?: string;
      };
      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        return;
      }

      sessionPromise
        .then((session) => {
          if (isClosed) return;
          if (parsed.type === "audio" && parsed.data) {
            session.sendRealtimeInput({
              audio: { data: parsed.data, mimeType: "audio/pcm;rate=16000" },
            });
          } else if (parsed.type === "text" && parsed.text) {
            session.sendRealtimeInput({
              text: parsed.text,
            });
          } else if (parsed.type === "language" && parsed.language) {
            session.sendContextUpdate({
              systemInstruction: buildTiloSystemInstruction(parsed.language),
            });
          }
        })
        .catch(() => {
          // Handled by initial sessionPromise rejection
        });
    });

    clientWs.on("close", () => {
      isClosed = true;
      sessionPromise
        .then((session) => {
          session.close();
        })
        .catch(() => {
          // Ignore cleanup failure
        });
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
