import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
} from "@google/genai";

export const SUPPORTED_LANGUAGES: Record<string, string> = {
  en: "English",
  fr: "French",
  es: "Spanish",
  it: "Italian",
  pt: "Portuguese",
};

export interface ConversationTurn {
  speaker: "user" | "tilo";
  text: string;
}

export function buildTiloSystemInstruction(
  preferredLangCode: string,
  history: ConversationTurn[] = []
): string {
  const preferredLanguage = SUPPORTED_LANGUAGES[preferredLangCode] ?? "English";

  const historyBlock =
    history.length > 0
      ? `\nRecent conversation context (continue naturally without repeating greetings):\n${history
          .slice(-8)
          .map((t) => `${t.speaker === "tilo" ? "Tilo" : "Visitor"}: ${t.text}`)
          .join("\n")}\n`
      : "";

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
   - Drove new business acquisition through in-person prospecting and negotiation (5+ meetings per day) and co-led 2 marketing campaigns.
   - Managed CRM pipeline with daily reporting and weekly forecasting for France revenue tracking.

Education:
1. ESCE International Business School — Master in Management (Grande École Program), Sales Engineering · La Défense, France · Class of 2027
   - Exchange Program at Coastal Carolina University (CCU), South Carolina, USA (Jun 2023 – Aug 2023).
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
- If asked something unrelated to Timéo or not on his CV, politely clarify what isn't documented and steer back constructively to Timéo's experience or how to contact him directly.${historyBlock}`;
}

export function createLiveClient(): GoogleGenAI | null {
  if (!process.env.GEMINI_API_KEY) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function pcm16kBase64ToWavBase64(pcm16kBase64: string): string {
  const pcmBuffer = Buffer.from(pcm16kBase64, "base64");
  const header = Buffer.alloc(44);
  const dataLen = pcmBuffer.length;

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataLen, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(16000, 24); // Sample rate
  header.writeUInt32LE(32000, 28); // Byte rate
  header.writeUInt16LE(2, 32); // Block align
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write("data", 36);
  header.writeUInt32LE(dataLen, 40);

  return Buffer.concat([header, pcmBuffer]).toString("base64");
}

export interface TiloTurnRequest {
  lang?: string;
  text?: string;
  audioPcm16kBase64?: string;
  history?: ConversationTurn[];
}

export async function runSingleTiloTurn(
  liveAi: GoogleGenAI,
  params: TiloTurnRequest,
  emit: (payload: Record<string, unknown>) => void
): Promise<void> {
  const lang = params.lang ?? "en";
  const history = Array.isArray(params.history) ? params.history : [];

  await new Promise<void>((resolve) => {
    let settled = false;
    let sessionRef: Awaited<ReturnType<typeof liveAi.live.connect>> | null =
      null;

    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        sessionRef?.close();
      } catch {
        // Ignore close errors
      }
      resolve();
    };

    const timeout = setTimeout(() => {
      emit({
        type: "error",
        message: "Voice response timed out. Please try again.",
      });
      finish();
    }, 25000);

    liveAi.live
      .connect({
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
          systemInstruction: buildTiloSystemInstruction(lang, history),
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              emit({
                type: "inputTranscript",
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              emit({
                type: "outputTranscript",
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                emit({
                  type: "audio",
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.turnComplete) {
              clearTimeout(timeout);
              emit({ type: "turnComplete" });
              finish();
            }
          },
          onerror: (err) => {
            clearTimeout(timeout);
            emit({
              type: "error",
              message:
                err instanceof Error
                  ? err.message
                  : "Live voice connection encountered an error.",
            });
            finish();
          },
          onclose: () => {
            clearTimeout(timeout);
            finish();
          },
        },
      })
      .then((session) => {
        sessionRef = session;
        if (settled) {
          session.close();
          return;
        }

        const parts: Array<
          | { text: string }
          | { inlineData: { data: string; mimeType: string } }
        > = [];

        if (params.audioPcm16kBase64) {
          const wavBase64 = pcm16kBase64ToWavBase64(params.audioPcm16kBase64);
          parts.push({
            inlineData: {
              data: wavBase64,
              mimeType: "audio/wav",
            },
          });
        }

        if (params.text) {
          parts.push({ text: params.text });
        }

        if (parts.length === 0) {
          clearTimeout(timeout);
          emit({ type: "turnComplete" });
          finish();
          return;
        }

        session.sendClientContent({
          turns: [
            {
              role: "user",
              parts,
            },
          ],
          turnComplete: true,
        });
      })
      .catch((err) => {
        clearTimeout(timeout);
        emit({
          type: "error",
          message:
            err instanceof Error
              ? err.message
              : "Unable to connect to Gemini Live API.",
        });
        finish();
      });
  });
}
