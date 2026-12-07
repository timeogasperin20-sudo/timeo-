import { useCallback, useEffect, useRef, useState } from "react";
import { LANGUAGES, LanguageCode } from "../data/timeo";

export type VoiceConnectionState =
  | "idle"
  | "connecting"
  | "listening"
  | "speaking"
  | "error";

export interface TranscriptEntry {
  id: string;
  speaker: "user" | "tilo";
  text: string;
  isPartial?: boolean;
}

interface ServerMessage {
  type?: string;
  sessionId?: string;
  data?: string;
  text?: string;
  message?: string;
}

function downsampleTo16k(
  input: Float32Array,
  sourceSampleRate: number
): Float32Array {
  if (sourceSampleRate === 16000) {
    return input;
  }
  const ratio = sourceSampleRate / 16000;
  const outputLength = Math.floor(input.length / ratio);
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const pos = i * ratio;
    const index = Math.floor(pos);
    const frac = pos - index;
    const a = input[index] ?? 0;
    const b = input[Math.min(index + 1, input.length - 1)] ?? a;
    output[i] = a + (b - a) * frac;
  }
  return output;
}

function float32ToInt16(float32: Float32Array): Int16Array {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return int16;
}

function int16ToBase64(int16: Int16Array): string {
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function concatInt16Arrays(chunks: Int16Array[]): Int16Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const merged = new Int16Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

function base64ToFloat32Pcm24(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(len / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export function useTiloVoice(initialLanguage: LanguageCode = "en") {
  const [language, setLanguageState] = useState<LanguageCode>(initialLanguage);
  const [status, setStatus] = useState<VoiceConnectionState>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [audioLevel, setAudioLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const sseAbortRef = useRef<AbortController | null>(null);
  const turnAbortRef = useRef<AbortController | null>(null);
  const httpSessionIdRef = useRef<string | null>(null);
  const transportModeRef = useRef<"ws" | "http" | "turn" | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef<boolean>(false);
  const statusRef = useRef<VoiceConnectionState>("idle");
  const languageRef = useRef<LanguageCode>(initialLanguage);
  const rafRef = useRef<number | null>(null);
  const micLevelRef = useRef<number>(0);
  const pendingPromptRef = useRef<string | null>(null);
  const httpSendQueueRef = useRef<Promise<void>>(Promise.resolve());
  const transcriptRef = useRef<TranscriptEntry[]>([]);

  // VAD buffers for Vercel turn-based mode
  const turnInFlightRef = useRef<boolean>(false);
  const vadActiveRef = useRef<boolean>(false);
  const vadSilenceFramesRef = useRef<number>(0);
  const preRollRef = useRef<Int16Array[]>([]);
  const recordedChunksRef = useRef<Int16Array[]>([]);

  const updateStatus = useCallback((next: VoiceConnectionState) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  const clearPlaybackQueue = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const resetVadState = useCallback(() => {
    vadActiveRef.current = false;
    vadSilenceFramesRef.current = 0;
    preRollRef.current = [];
    recordedChunksRef.current = [];
  }, []);

  const sendToTransport = useCallback(
    (payload: Record<string, unknown>) => {
      if (
        transportModeRef.current === "ws" &&
        wsRef.current?.readyState === WebSocket.OPEN
      ) {
        wsRef.current.send(JSON.stringify(payload));
        return;
      }

      if (
        transportModeRef.current === "http" &&
        httpSessionIdRef.current
      ) {
        const sessionId = httpSessionIdRef.current;
        httpSendQueueRef.current = httpSendQueueRef.current
          .then(async () => {
            if (!httpSessionIdRef.current) return;
            await fetch("/api/live/input", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "same-origin",
              body: JSON.stringify({ sessionId, ...payload }),
            });
          })
          .catch(() => {});
      }
    },
    []
  );

  const cleanupSession = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    clearPlaybackQueue();
    resetVadState();
    turnInFlightRef.current = false;

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }
    outputAnalyserRef.current = null;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    if (httpSessionIdRef.current) {
      const sid = httpSessionIdRef.current;
      httpSessionIdRef.current = null;
      fetch("/api/live/input", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ sessionId: sid, type: "close" }),
      }).catch(() => {});
    }

    if (sseAbortRef.current) {
      sseAbortRef.current.abort();
      sseAbortRef.current = null;
    }

    if (turnAbortRef.current) {
      turnAbortRef.current.abort();
      turnAbortRef.current = null;
    }

    transportModeRef.current = null;
    micLevelRef.current = 0;
    setAudioLevel(0);
  }, [clearPlaybackQueue, resetVadState]);

  const appendTranscriptChunk = useCallback(
    (speaker: "user" | "tilo", chunk: string) => {
      if (!chunk) return;
      setTranscript((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.speaker === speaker && last.isPartial) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...last,
            text: last.text + chunk,
          };
          return updated;
        }
        return [
          ...prev,
          {
            id: `${speaker}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            speaker,
            text: chunk.trimStart(),
            isPartial: true,
          },
        ];
      });
    },
    []
  );

  const finalizeSpeakerTurn = useCallback((speaker?: "user" | "tilo") => {
    setTranscript((prev) =>
      prev.map((entry) => {
        if (!entry.isPartial) return entry;
        if (speaker && entry.speaker !== speaker) return entry;
        return { ...entry, isPartial: false };
      })
    );
  }, []);

  const playPcm24Chunk = useCallback(
    (base64Data: string) => {
      const outCtx = outputAudioCtxRef.current;
      const analyser = outputAnalyserRef.current;
      if (!outCtx || !analyser) return;

      const float32 = base64ToFloat32Pcm24(base64Data);
      if (float32.length === 0) return;

      const audioBuffer = outCtx.createBuffer(1, float32.length, 24000);
      audioBuffer.getChannelData(0).set(float32);

      const source = outCtx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(analyser);

      const now = outCtx.currentTime;
      if (nextStartTimeRef.current < now) {
        nextStartTimeRef.current = now + 0.025;
      }

      activeSourcesRef.current.add(source);
      if (statusRef.current !== "speaking") {
        updateStatus("speaking");
      }

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        source.disconnect();
        if (
          activeSourcesRef.current.size === 0 &&
          transportModeRef.current !== null &&
          statusRef.current === "speaking"
        ) {
          updateStatus("listening");
        }
      };

      source.start(nextStartTimeRef.current);
      nextStartTimeRef.current += audioBuffer.duration;
    },
    [updateStatus]
  );

  const startLevelMeter = useCallback(() => {
    const frequencyData = new Uint8Array(64);
    const tick = () => {
      let outputLevel = 0;
      const analyser = outputAnalyserRef.current;
      if (analyser && activeSourcesRef.current.size > 0) {
        analyser.getByteFrequencyData(frequencyData);
        let sum = 0;
        for (let i = 0; i < 24; i++) {
          sum += frequencyData[i];
        }
        outputLevel = sum / (24 * 255);
      }

      const combined = Math.max(
        outputLevel,
        isMutedRef.current ? 0 : micLevelRef.current
      );
      setAudioLevel((prev) => prev * 0.65 + combined * 0.35);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const executeServerlessTurn = useCallback(
    async (options: { text?: string; audioPcm16kBase64?: string; hideUserEntry?: boolean }) => {
      if (transportModeRef.current !== "turn") return;
      if (turnInFlightRef.current) return;

      turnInFlightRef.current = true;
      resetVadState();

      if (turnAbortRef.current) {
        turnAbortRef.current.abort();
      }
      const controller = new AbortController();
      turnAbortRef.current = controller;

      const historySnapshot = transcriptRef.current
        .filter((e) => !e.isPartial)
        .slice(-8)
        .map((e) => ({ speaker: e.speaker, text: e.text }));

      let voicePlaceholderId: string | null = null;
      if (options.audioPcm16kBase64 && !options.hideUserEntry) {
        voicePlaceholderId = `user-voice-${Date.now()}`;
        setTranscript((prev) => [
          ...prev.map((e) => ({ ...e, isPartial: false })),
          {
            id: voicePlaceholderId!,
            speaker: "user",
            text: "Voice message",
            isPartial: true,
          },
        ]);
      }

      try {
        const response = await fetch("/api/tilo-turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          signal: controller.signal,
          body: JSON.stringify({
            lang: languageRef.current,
            text: options.text,
            audioPcm16kBase64: options.audioPcm16kBase64,
            history: historySnapshot,
          }),
        });

        if (!response.ok || !response.body) {
          throw new Error(
            response.status === 404
              ? "Voice API (/api/tilo-turn) is unavailable. Check your Vercel deployment and GEMINI_API_KEY."
              : `Unable to reach Tilo (${response.status}).`
          );
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let receivedInputTranscript = false;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const rawEvent of events) {
            const dataLines = rawEvent
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trimStart());

            if (dataLines.length === 0) continue;

            let msg: ServerMessage;
            try {
              msg = JSON.parse(dataLines.join("\n")) as ServerMessage;
            } catch {
              continue;
            }

            if (msg.type === "inputTranscript" && msg.text) {
              if (!receivedInputTranscript && voicePlaceholderId) {
                receivedInputTranscript = true;
                const targetId = voicePlaceholderId;
                setTranscript((prev) =>
                  prev.map((e) =>
                    e.id === targetId ? { ...e, text: msg.text!, isPartial: true } : e
                  )
                );
              } else {
                appendTranscriptChunk("user", msg.text);
              }
            } else if (msg.type === "outputTranscript" && msg.text) {
              finalizeSpeakerTurn("user");
              appendTranscriptChunk("tilo", msg.text);
            } else if (msg.type === "audio" && msg.data) {
              finalizeSpeakerTurn("user");
              playPcm24Chunk(msg.data);
            } else if (msg.type === "turnComplete") {
              finalizeSpeakerTurn();
              if (activeSourcesRef.current.size === 0) {
                updateStatus("listening");
              }
            } else if (msg.type === "error") {
              throw new Error(msg.message ?? "Live voice error.");
            }
          }
        }

        finalizeSpeakerTurn();
        if (
          activeSourcesRef.current.size === 0 &&
          transportModeRef.current === "turn"
        ) {
          updateStatus("listening");
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : "Connection error. Please try again.";
        setErrorMessage(message);
        cleanupSession();
        updateStatus("error");
      } finally {
        turnInFlightRef.current = false;
      }
    },
    [
      appendTranscriptChunk,
      cleanupSession,
      finalizeSpeakerTurn,
      playPcm24Chunk,
      resetVadState,
      updateStatus,
    ]
  );

  const startMicPipeline = useCallback(
    (inputCtx: AudioContext, stream: MediaStream) => {
      if (processorRef.current) return;

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      const zeroGain = inputCtx.createGain();
      zeroGain.gain.value = 0;

      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(inputCtx.destination);

      processor.onaudioprocess = (event) => {
        if (transportModeRef.current === null) return;
        const channelData = event.inputBuffer.getChannelData(0);

        if (isMutedRef.current) {
          micLevelRef.current = 0;
          return;
        }

        let sumSq = 0;
        for (let i = 0; i < channelData.length; i++) {
          sumSq += channelData[i] * channelData[i];
        }
        const rms = Math.sqrt(sumSq / channelData.length);
        micLevelRef.current = Math.min(1, rms * 5.5);

        const pcm16kFloat = downsampleTo16k(channelData, inputCtx.sampleRate);
        const pcm16kInt16 = float32ToInt16(pcm16kFloat);

        if (transportModeRef.current === "turn") {
          // Pause VAD while Tilo is speaking or a turn is in flight
          if (
            turnInFlightRef.current ||
            statusRef.current === "speaking" ||
            activeSourcesRef.current.size > 0
          ) {
            resetVadState();
            return;
          }

          const speechThreshold = 0.022;
          if (rms > speechThreshold) {
            if (!vadActiveRef.current) {
              vadActiveRef.current = true;
              recordedChunksRef.current = [...preRollRef.current];
              preRollRef.current = [];
            }
            vadSilenceFramesRef.current = 0;
            recordedChunksRef.current.push(pcm16kInt16);
          } else if (vadActiveRef.current) {
            vadSilenceFramesRef.current += 1;
            recordedChunksRef.current.push(pcm16kInt16);

            // ~1s of trailing silence (4 frames * 256ms) ends utterance
            if (vadSilenceFramesRef.current >= 4) {
              const merged = concatInt16Arrays(recordedChunksRef.current);
              resetVadState();
              // Require at least ~0.4s of audio (6400 samples @ 16kHz)
              if (merged.length >= 6400) {
                const audioBase64 = int16ToBase64(merged);
                void executeServerlessTurn({ audioPcm16kBase64: audioBase64 });
              }
            }
          } else {
            preRollRef.current.push(pcm16kInt16);
            if (preRollRef.current.length > 2) {
              preRollRef.current.shift();
            }
          }
          return;
        }

        const base64 = int16ToBase64(pcm16kInt16);
        sendToTransport({ type: "audio", data: base64 });
      };

      startLevelMeter();
    },
    [executeServerlessTurn, resetVadState, sendToTransport, startLevelMeter]
  );

  const handleServerMessage = useCallback(
    (msg: ServerMessage, inputCtx: AudioContext, stream: MediaStream) => {
      if (msg.type === "session" && msg.sessionId) {
        httpSessionIdRef.current = msg.sessionId;
        return;
      }

      if (msg.type === "ready") {
        startMicPipeline(inputCtx, stream);
        updateStatus("listening");
        const langOption =
          LANGUAGES.find((l) => l.code === languageRef.current) ?? LANGUAGES[0];

        const promptToSend = pendingPromptRef.current;
        pendingPromptRef.current = null;

        if (promptToSend) {
          setTranscript((prev) => [
            ...prev.map((e) => ({ ...e, isPartial: false })),
            {
              id: `user-${Date.now()}`,
              speaker: "user",
              text: promptToSend,
              isPartial: false,
            },
          ]);
          sendToTransport({ type: "text", text: promptToSend });
        } else {
          sendToTransport({
            type: "text",
            text: langOption.greetingPrompt,
          });
        }
      } else if (msg.type === "audio" && msg.data) {
        finalizeSpeakerTurn("user");
        playPcm24Chunk(msg.data);
      } else if (msg.type === "inputTranscript" && msg.text) {
        finalizeSpeakerTurn("tilo");
        appendTranscriptChunk("user", msg.text);
      } else if (msg.type === "outputTranscript" && msg.text) {
        finalizeSpeakerTurn("user");
        appendTranscriptChunk("tilo", msg.text);
      } else if (msg.type === "interrupted") {
        clearPlaybackQueue();
        finalizeSpeakerTurn();
        updateStatus("listening");
      } else if (msg.type === "turnComplete") {
        finalizeSpeakerTurn();
        if (activeSourcesRef.current.size === 0) {
          updateStatus("listening");
        }
      } else if (msg.type === "error") {
        setErrorMessage(
          msg.message ?? "Unable to maintain voice connection."
        );
        cleanupSession();
        updateStatus("error");
      } else if (msg.type === "closed") {
        finalizeSpeakerTurn();
        cleanupSession();
        if (statusRef.current !== "error") {
          updateStatus("idle");
        }
      }
    },
    [
      appendTranscriptChunk,
      cleanupSession,
      clearPlaybackQueue,
      finalizeSpeakerTurn,
      playPcm24Chunk,
      sendToTransport,
      startMicPipeline,
      updateStatus,
    ]
  );

  const activateVercelTurnMode = useCallback(
    async (inputCtx: AudioContext, stream: MediaStream) => {
      transportModeRef.current = "turn";
      startMicPipeline(inputCtx, stream);
      updateStatus("listening");

      const langOption =
        LANGUAGES.find((l) => l.code === languageRef.current) ?? LANGUAGES[0];
      const promptToSend = pendingPromptRef.current;
      pendingPromptRef.current = null;

      if (promptToSend) {
        setTranscript((prev) => [
          ...prev.map((e) => ({ ...e, isPartial: false })),
          {
            id: `user-${Date.now()}`,
            speaker: "user",
            text: promptToSend,
            isPartial: false,
          },
        ]);
        await executeServerlessTurn({ text: promptToSend });
      } else {
        await executeServerlessTurn({
          text: langOption.greetingPrompt,
          hideUserEntry: true,
        });
      }
    },
    [executeServerlessTurn, startMicPipeline, updateStatus]
  );

  const connectHttpStream = useCallback(
    async (inputCtx: AudioContext, stream: MediaStream) => {
      const controller = new AbortController();
      sseAbortRef.current = controller;
      transportModeRef.current = "http";

      try {
        const response = await fetch(
          `/api/live/stream?lang=${encodeURIComponent(languageRef.current)}`,
          {
            method: "GET",
            credentials: "same-origin",
            headers: { Accept: "text/event-stream" },
            signal: controller.signal,
          }
        );

        // On Vercel / serverless platforms, /api/live/stream returns 404: seamlessly switch to /api/tilo-turn
        if (response.status === 404) {
          sseAbortRef.current = null;
          await activateVercelTurnMode(inputCtx, stream);
          return;
        }

        if (!response.ok || !response.body) {
          throw new Error(
            `Unable to connect voice stream (${response.status}).`
          );
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const rawEvent of events) {
            const dataLines = rawEvent
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trimStart());

            if (dataLines.length === 0) continue;

            try {
              const msg = JSON.parse(dataLines.join("\n")) as ServerMessage;
              handleServerMessage(msg, inputCtx, stream);
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        }

        finalizeSpeakerTurn();
        if (
          statusRef.current !== "idle" &&
          statusRef.current !== "error"
        ) {
          cleanupSession();
          updateStatus("idle");
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : "Connection error. Please try again.";
        setErrorMessage(message);
        cleanupSession();
        updateStatus("error");
      }
    },
    [
      activateVercelTurnMode,
      cleanupSession,
      finalizeSpeakerTurn,
      handleServerMessage,
      updateStatus,
    ]
  );

  const startSession = useCallback(
    async (initialPrompt?: string) => {
      if (
        statusRef.current === "connecting" ||
        statusRef.current === "listening" ||
        statusRef.current === "speaking"
      ) {
        if (initialPrompt && transportModeRef.current !== null) {
          setTranscript((prev) => [
            ...prev.map((e) => ({ ...e, isPartial: false })),
            {
              id: `user-${Date.now()}`,
              speaker: "user",
              text: initialPrompt,
              isPartial: false,
            },
          ]);
          if (transportModeRef.current === "turn") {
            void executeServerlessTurn({ text: initialPrompt });
          } else {
            sendToTransport({ type: "text", text: initialPrompt });
          }
        }
        return;
      }

      setErrorMessage(null);
      updateStatus("connecting");
      pendingPromptRef.current = initialPrompt ?? null;

      try {
        const inputCtx = new AudioContext({ sampleRate: 16000 });
        const outputCtx = new AudioContext({ sampleRate: 24000 });
        if (inputCtx.state === "suspended") await inputCtx.resume();
        if (outputCtx.state === "suspended") await outputCtx.resume();

        const analyser = outputCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.connect(outputCtx.destination);

        inputAudioCtxRef.current = inputCtx;
        outputAudioCtxRef.current = outputCtx;
        outputAnalyserRef.current = analyser;
        nextStartTimeRef.current = outputCtx.currentTime;

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        mediaStreamRef.current = stream;

        const protocol = location.protocol === "https:" ? "wss:" : "ws:";
        const ws = new WebSocket(
          `${protocol}//${location.host}/live?lang=${languageRef.current}`
        );
        wsRef.current = ws;
        transportModeRef.current = "ws";

        let wsOpened = false;
        let fellBackToHttp = false;

        const triggerHttpFallback = () => {
          if (fellBackToHttp || statusRef.current === "idle") return;
          fellBackToHttp = true;
          try {
            ws.close();
          } catch {
            // Ignore
          }
          wsRef.current = null;
          void connectHttpStream(inputCtx, stream);
        };

        const openTimeout = window.setTimeout(() => {
          if (!wsOpened) {
            triggerHttpFallback();
          }
        }, 1800);

        ws.onopen = () => {
          if (fellBackToHttp) return;
          wsOpened = true;
          window.clearTimeout(openTimeout);
          startMicPipeline(inputCtx, stream);
        };

        ws.onmessage = (event) => {
          if (fellBackToHttp) return;
          let msg: ServerMessage;
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }
          handleServerMessage(msg, inputCtx, stream);
        };

        ws.onerror = () => {
          if (fellBackToHttp) return;
          window.clearTimeout(openTimeout);
          if (!wsOpened) {
            triggerHttpFallback();
            return;
          }
          setErrorMessage("Connection error. Please try again.");
          cleanupSession();
          updateStatus("error");
        };

        ws.onclose = () => {
          if (fellBackToHttp) return;
          window.clearTimeout(openTimeout);
          if (!wsOpened) {
            triggerHttpFallback();
            return;
          }
          finalizeSpeakerTurn();
          if (
            statusRef.current !== "idle" &&
            statusRef.current !== "error"
          ) {
            cleanupSession();
            updateStatus("idle");
          }
        };
      } catch (err) {
        const message =
          err instanceof Error && err.name === "NotAllowedError"
            ? "Microphone permission was declined. Enable microphone access to speak with Tilo."
            : err instanceof Error
              ? err.message
              : "Could not initialize audio session.";
        setErrorMessage(message);
        cleanupSession();
        updateStatus("error");
      }
    },
    [
      cleanupSession,
      connectHttpStream,
      executeServerlessTurn,
      finalizeSpeakerTurn,
      handleServerMessage,
      sendToTransport,
      startMicPipeline,
      updateStatus,
    ]
  );

  const stopSession = useCallback(() => {
    finalizeSpeakerTurn();
    cleanupSession();
    setErrorMessage(null);
    updateStatus("idle");
  }, [cleanupSession, finalizeSpeakerTurn, updateStatus]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      return next;
    });
  }, []);

  const setLanguage = useCallback(
    (nextLang: LanguageCode) => {
      languageRef.current = nextLang;
      setLanguageState(nextLang);
      if (
        transportModeRef.current === "ws" ||
        transportModeRef.current === "http"
      ) {
        sendToTransport({ type: "language", language: nextLang });
      }
    },
    [sendToTransport]
  );

  const sendTextMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (
        transportModeRef.current !== null &&
        statusRef.current !== "connecting"
      ) {
        finalizeSpeakerTurn();
        setTranscript((prev) => [
          ...prev,
          {
            id: `user-${Date.now()}`,
            speaker: "user",
            text: trimmed,
            isPartial: false,
          },
        ]);
        if (transportModeRef.current === "turn") {
          void executeServerlessTurn({ text: trimmed });
        } else {
          sendToTransport({ type: "text", text: trimmed });
        }
      } else {
        void startSession(trimmed);
      }
    },
    [executeServerlessTurn, finalizeSpeakerTurn, sendToTransport, startSession]
  );

  useEffect(() => {
    return () => {
      cleanupSession();
    };
  }, [cleanupSession]);

  return {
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
  };
}
