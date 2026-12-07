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

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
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

  const updateStatus = useCallback((next: VoiceConnectionState) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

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

  const cleanupSession = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    clearPlaybackQueue();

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

    micLevelRef.current = 0;
    setAudioLevel(0);
  }, [clearPlaybackQueue]);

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

  const playPcm24Chunk = useCallback((base64Data: string) => {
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
        wsRef.current?.readyState === WebSocket.OPEN &&
        statusRef.current === "speaking"
      ) {
        updateStatus("listening");
      }
    };

    source.start(nextStartTimeRef.current);
    nextStartTimeRef.current += audioBuffer.duration;
  }, [updateStatus]);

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

  const startSession = useCallback(
    async (initialPrompt?: string) => {
      if (
        statusRef.current === "connecting" ||
        statusRef.current === "listening" ||
        statusRef.current === "speaking"
      ) {
        if (initialPrompt && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "text", text: initialPrompt }));
          setTranscript((prev) => [
            ...prev.map((e) => ({ ...e, isPartial: false })),
            {
              id: `user-${Date.now()}`,
              speaker: "user",
              text: initialPrompt,
              isPartial: false,
            },
          ]);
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

        ws.onopen = () => {
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          // Mute local monitor loop while keeping processor running
          const zeroGain = inputCtx.createGain();
          zeroGain.gain.value = 0;

          source.connect(processor);
          processor.connect(zeroGain);
          zeroGain.connect(inputCtx.destination);

          processor.onaudioprocess = (event) => {
            if (ws.readyState !== WebSocket.OPEN) return;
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

            const pcm16k = downsampleTo16k(channelData, inputCtx.sampleRate);
            const base64 = float32ToPcm16Base64(pcm16k);
            ws.send(JSON.stringify({ type: "audio", data: base64 }));
          };

          startLevelMeter();
        };

        ws.onmessage = (event) => {
          let msg: {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
          };
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }

          if (msg.type === "ready") {
            updateStatus("listening");
            const langOption =
              LANGUAGES.find((l) => l.code === languageRef.current) ??
              LANGUAGES[0];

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
              ws.send(JSON.stringify({ type: "text", text: promptToSend }));
            } else {
              ws.send(
                JSON.stringify({
                  type: "text",
                  text: langOption.greetingPrompt,
                })
              );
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
        };

        ws.onerror = () => {
          setErrorMessage("WebSocket connection error. Please try again.");
          cleanupSession();
          updateStatus("error");
        };

        ws.onclose = () => {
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
      appendTranscriptChunk,
      cleanupSession,
      clearPlaybackQueue,
      finalizeSpeakerTurn,
      playPcm24Chunk,
      startLevelMeter,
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

  const setLanguage = useCallback((nextLang: LanguageCode) => {
    languageRef.current = nextLang;
    setLanguageState(nextLang);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: "language", language: nextLang })
      );
    }
  }, []);

  const sendTextMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (wsRef.current?.readyState === WebSocket.OPEN) {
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
        wsRef.current.send(JSON.stringify({ type: "text", text: trimmed }));
      } else {
        startSession(trimmed);
      }
    },
    [finalizeSpeakerTurn, startSession]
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
