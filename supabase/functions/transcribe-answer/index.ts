import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_MODELS = ["gemini-2.5-flash-lite", "gemini-2.0-flash-lite"];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ status: "error", message: "Method not allowed" }, 405);
  }

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    return jsonResponse(
      {
        status: "unconfigured",
        message: "GEMINI_API_KEY secret is not configured in Supabase Edge Functions.",
      },
      503
    );
  }

  try {
    const body = await req.json();
    const audioBase64 = String(body.audioBase64 || "");
    const rawMime = String(body.mimeType || "audio/webm");
    // Strip codec parameters like ";codecs=opus" because Gemini inlineData expects clean MIME types
    const mimeType = rawMime.split(";")[0].trim() || "audio/webm";
    const questionText = String(body.questionText || "");
    const questionType = String(body.questionType || "likert_5");
    const scale = Array.isArray(body.scale) ? body.scale : [];

    if (!audioBase64 || audioBase64.length > 3_000_000) {
      return jsonResponse(
        { status: "ambiguous", clarificationPrompt: "No audio received. Please try again." },
        400
      );
    }

    const scaleDesc =
      scale.length > 0
        ? scale.map((s: { value: unknown; label: unknown }) => `${s.value} = ${s.label}`).join(", ")
        : "1 = Not relevant, 2 = Slightly relevant, 3 = Moderately relevant, 4 = Highly relevant, 5 = Extremely relevant";

    const prompt = [
      "You are a fast, accurate voice survey answer recognizer. Listen to the attached short audio clip (it may have background noise, car noise, or Indian/global accents).",
      `Question type: ${questionType}`,
      `Question: ${questionText}`,
      `Valid scale: ${scaleDesc}`,
      "",
      "Return ONLY valid JSON with these exact keys:",
      '{ "transcript": string, "status": "valid" | "ambiguous" | "command", "value": number | string | null, "label": string | null, "note": string, "command": "repeat" | "back" | "skip" | "pause" | null, "clarificationPrompt": string | null }',
      "",
      "Rules:",
      '1. Commands first: if speaker says "repeat"/"say again" -> command="repeat"; "back"/"previous"/"wrong"/"wrong response"/"previous was wrong"/"undo"/"revert" -> command="back"; "skip"/"next" -> command="skip"; "pause"/"stop" -> command="pause". Set status="command".',
      '2. For likert_5: if speaker says ANY single rating digit (1-5) or matching scale label (even with background noise or repetition like "3, 3" -> 3, or self-correction like "3, no 2" -> 2), set status="valid", numeric value, matching scale label, and put any extra commentary in note.',
      '3. For yes_no: map yes/yeah/yep/correct -> value="yes", label="Yes"; no/nope -> value="no", label="No".',
      "4. For short_text: transcribe the spoken comment into value and label, status=\"valid\".",
      '5. If the audio is pure silence/noise with no intelligible speech or genuinely ambiguous (e.g. "four or five"), set status="ambiguous" with a brief clarificationPrompt.',
    ].join("\n");

    let lastErr = "Gemini request failed";

    for (const model of GEMINI_MODELS) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;

      const gemRes = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType,
                    data: audioBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!gemRes.ok) {
        lastErr = `Gemini ${model} HTTP ${gemRes.status}`;
        continue;
      }

      const gemData = await gemRes.json();
      const text =
        gemData?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = {
          transcript: "",
          status: "ambiguous",
          clarificationPrompt: "Could not understand clearly. Please repeat your rating.",
        };
      }

      return jsonResponse({
        transcript: String(parsed.transcript || ""),
        status: parsed.status || "ambiguous",
        value: parsed.value ?? null,
        label: parsed.label ?? null,
        note: String(parsed.note || ""),
        command: parsed.command ?? null,
        clarificationPrompt: parsed.clarificationPrompt ?? null,
        model,
      });
    }

    return jsonResponse(
      {
        status: "ambiguous",
        transcript: "",
        clarificationPrompt: "Voice service was temporarily busy. Please repeat or tap an option.",
        error: lastErr,
      },
      200
    );
  } catch (err) {
    return jsonResponse(
      {
        status: "error",
        message: err instanceof Error ? err.message : String(err),
      },
      500
    );
  }
});

function jsonResponse(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}
