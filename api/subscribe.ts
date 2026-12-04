// Vercel serverless function: adds a signup to Flodesk.
// The API key is read from the FLODESK_API_KEY env var and never returned.
//
// source "newsletter" adds the subscriber to the Email Newsletter segment only.
// Missing source or "roadmap" keeps the original Money Roadmap + Newsletter segments.

type Req = {
  method?: string;
  body?: unknown;
};
type Res = {
  status: (code: number) => Res;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
};

const FLODESK_URL = "https://api.flodesk.com/v1/subscribers";
const ROADMAP_SEGMENT_IDS = [
  "6aeb8c93a8e60497c27ca58b", // Money Roadmap
  "616db0c9a89c5d166a4890bd", // Email Newsletter
];
const NEWSLETTER_SEGMENT_IDS = [
  "616db0c9a89c5d166a4890bd", // Email Newsletter
];
const ALLOWED_SOURCES = new Set(["", "roadmap", "newsletter"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function filledHoneypot(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "";
}

function readName(body: Record<string, unknown>): string {
  const raw =
    typeof body.first_name === "string"
      ? body.first_name
      : typeof body.name === "string"
        ? body.name
        : "";
  return raw.trim().slice(0, 100);
}

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  let body: Record<string, unknown> = {};
  try {
    body =
      typeof req.body === "string"
        ? JSON.parse(req.body)
        : ((req.body as Record<string, unknown>) ?? {});
  } catch {
    return res.status(400).json({ ok: false, error: "Invalid request" });
  }

  // Honeypot: real people never fill these hidden fields.
  // "website" is used by the Roadmap form; "company" by the newsletter forms.
  if (filledHoneypot(body.website) || filledHoneypot(body.company)) {
    return res.status(200).json({ ok: true });
  }

  const source = typeof body.source === "string" ? body.source.trim().toLowerCase() : "";
  if (!ALLOWED_SOURCES.has(source)) {
    return res.status(400).json({ ok: false, error: "Invalid request" });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const firstName = readName(body);

  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return res.status(400).json({ ok: false, error: "Please enter a valid email address." });
  }

  const apiKey = process.env.FLODESK_API_KEY;
  if (!apiKey) {
    console.error("FLODESK_API_KEY is not set");
    return res.status(500).json({ ok: false, error: "Signup is temporarily unavailable." });
  }

  const segment_ids = source === "newsletter" ? NEWSLETTER_SEGMENT_IDS : ROADMAP_SEGMENT_IDS;
  const payload: Record<string, unknown> = { email, segment_ids };
  if (firstName) payload.first_name = firstName;

  try {
    const response = await fetch(FLODESK_URL, {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${apiKey}:`).toString("base64"),
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "MatthewVargaSite (matthewvarga.com)",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      console.error("Flodesk error", response.status);
      return res.status(502).json({ ok: false, error: "Signup failed. Please try again." });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Flodesk request failed", err instanceof Error ? err.message : "unknown");
    return res.status(502).json({ ok: false, error: "Signup failed. Please try again." });
  }
}
