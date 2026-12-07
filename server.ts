import "dotenv/config";
import crypto from "crypto";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocket, WebSocketServer } from "ws";
import {
  LiveServerMessage,
  Modality,
  ThinkingLevel,
} from "@google/genai";
import {
  buildTiloSystemInstruction,
  createLiveClient,
  runSingleTiloTurn,
  TiloTurnRequest,
} from "./api/_tiloCore.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const liveAi = createLiveClient();

interface LiveBridge {
  sendAudio: (base64Pcm16k: string) => void;
  sendText: (text: string) => void;
  updateLanguage: (langCode: string) => void;
  close: () => void;
}

function createLiveBridge(
  initialLang: string,
  emit: (payload: Record<string, unknown>) => void
): LiveBridge {
  if (!liveAi) {
    emit({
      type: "error",
      message:
        "Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.",
    });
    return {
      sendAudio: () => {},
      sendText: () => {},
      updateLanguage: () => {},
      close: () => {},
    };
  }

  let closed = false;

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
        if (!closed) {
          emit({ type: "ready" });
        }
      },
      onmessage: (message: LiveServerMessage) => {
        if (closed) return;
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

        if (content?.interrupted) {
          emit({ type: "interrupted" });
        }

        if (content?.turnComplete) {
          emit({ type: "turnComplete" });
        }
      },
      onerror: (err) => {
        if (closed) return;
        const errMessage =
          err instanceof Error
            ? err.message
            : "Live voice connection encountered an error.";
        emit({ type: "error", message: errMessage });
      },
      onclose: () => {
        if (!closed) {
          emit({ type: "closed" });
        }
      },
    },
  });

  sessionPromise.catch((err) => {
    if (closed) return;
    const errMessage =
      err instanceof Error
        ? err.message
        : "Unable to start Gemini Live session.";
    emit({ type: "error", message: errMessage });
  });

  return {
    sendAudio: (base64Pcm16k: string) => {
      sessionPromise
        .then((session) => {
          if (!closed && base64Pcm16k) {
            session.sendRealtimeInput({
              audio: {
                data: base64Pcm16k,
                mimeType: "audio/pcm;rate=16000",
              },
            });
          }
        })
        .catch(() => {});
    },
    sendText: (text: string) => {
      sessionPromise
        .then((session) => {
          if (!closed && text) {
            session.sendRealtimeInput({ text });
          }
        })
        .catch(() => {});
    },
    updateLanguage: (langCode: string) => {
      sessionPromise
        .then((session) => {
          if (!closed && langCode) {
            session.sendContextUpdate({
              systemInstruction: buildTiloSystemInstruction(langCode),
            });
          }
        })
        .catch(() => {});
    },
    close: () => {
      if (closed) return;
      closed = true;
      sessionPromise
        .then((session) => {
          session.close();
        })
        .catch(() => {});
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "6mb" }));

  const httpSessions = new Map<string, LiveBridge>();

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post("/api/tilo-turn", async (req, res) => {
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    if (!liveAi) {
      writeEvent({
        type: "error",
        message:
          "Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.",
      });
      res.end();
      return;
    }

    await runSingleTiloTurn(
      liveAi,
      (req.body ?? {}) as TiloTurnRequest,
      writeEvent
    );

    if (!res.writableEnded) {
      res.end();
    }
  });

  // HTTP SSE fallback stream for environments where WebSocket upgrades are blocked
  app.get("/api/live/stream", (req, res) => {
    const lang =
      typeof req.query.lang === "string" ? req.query.lang : "en";
    const sessionId = crypto.randomUUID();

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    writeEvent({ type: "session", sessionId });

    const bridge = createLiveBridge(lang, writeEvent);
    httpSessions.set(sessionId, bridge);

    const keepAliveTimer = setInterval(() => {
      if (!res.writableEnded) {
        res.write(": keepalive\n\n");
      }
    }, 15000);

    req.on("close", () => {
      clearInterval(keepAliveTimer);
      httpSessions.delete(sessionId);
      bridge.close();
    });
  });

  app.post("/api/live/input", (req, res) => {
    const { sessionId, type, data, text, language } = req.body ?? {};
    if (typeof sessionId !== "string") {
      res.status(400).json({ error: "Missing sessionId" });
      return;
    }

    const bridge = httpSessions.get(sessionId);
    if (!bridge) {
      res.status(404).json({ error: "Live session not found or closed" });
      return;
    }

    if (type === "audio" && typeof data === "string") {
      bridge.sendAudio(data);
    } else if (type === "text" && typeof text === "string") {
      bridge.sendText(text);
    } else if (type === "language" && typeof language === "string") {
      bridge.updateLanguage(language);
    } else if (type === "close") {
      httpSessions.delete(sessionId);
      bridge.close();
    }

    res.json({ ok: true });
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
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const host = request.headers.host ?? "localhost";
    const reqUrl = new URL(request.url ?? "/", `http://${host}`);
    if (reqUrl.pathname === "/live") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", (clientWs: WebSocket, request) => {
    const host = request.headers.host ?? "localhost";
    const reqUrl = new URL(request.url ?? "/", `http://${host}`);
    const initialLang = reqUrl.searchParams.get("lang") ?? "en";

    const bridge = createLiveBridge(initialLang, (payload) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
      if (
        payload.type === "error" &&
        !liveAi &&
        clientWs.readyState === WebSocket.OPEN
      ) {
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

      if (parsed.type === "audio" && parsed.data) {
        bridge.sendAudio(parsed.data);
      } else if (parsed.type === "text" && parsed.text) {
        bridge.sendText(parsed.text);
      } else if (parsed.type === "language" && parsed.language) {
        bridge.updateLanguage(parsed.language);
      }
    });

    clientWs.on("close", () => {
      bridge.close();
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
