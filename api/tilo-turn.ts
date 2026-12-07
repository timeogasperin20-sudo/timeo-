import type { IncomingMessage, ServerResponse } from "http";
import {
  createLiveClient,
  runSingleTiloTurn,
  TiloTurnRequest,
} from "./_tiloCore";

const liveAi = createLiveClient();

async function readJsonBody(
  req: IncomingMessage & { body?: unknown }
): Promise<TiloTurnRequest> {
  if (req.body && typeof req.body === "object") {
    return req.body as TiloTurnRequest;
  }

  return await new Promise<TiloTurnRequest>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf-8");
        resolve(raw ? (JSON.parse(raw) as TiloTurnRequest) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  const writeEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  if (!liveAi) {
    writeEvent({
      type: "error",
      message:
        "GEMINI_API_KEY is missing in your deployment environment variables.",
    });
    res.end();
    return;
  }

  let body: TiloTurnRequest = {};
  try {
    body = await readJsonBody(req);
  } catch {
    writeEvent({ type: "error", message: "Invalid request payload." });
    res.end();
    return;
  }

  await runSingleTiloTurn(liveAi, body, writeEvent);
  if (!res.writableEnded) {
    res.end();
  }
}
