import { kv } from "@vercel/kv";

function genCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let code = "";
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export default async function handler(req, res) {
  if (!process.env.KV_REST_API_URL) {
    return res.status(501).json({ error: "KV not configured" });
  }

  if (req.method === "POST") {
    try {
      const data = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      const code = genCode();
      await kv.set(`share:${code}`, JSON.stringify(data), { ex: 365 * 24 * 60 * 60 });
      const origin = `https://${req.headers.host}`;
      return res.json({ url: `${origin}/p/${code}`, code });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  const { code } = req.query;
  if (!code) return res.status(400).json({ error: "Missing code" });
  try {
    const raw = await kv.get(`share:${code}`);
    if (!raw) return res.status(404).json({ error: "Not found" });
    return res.json(typeof raw === "string" ? JSON.parse(raw) : raw);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
