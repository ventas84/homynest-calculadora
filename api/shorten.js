export default async function handler(req, res) {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: "Missing url" });
  try {
    const resp = await fetch(
      `https://tinyurl.com/api-create.php?url=${encodeURIComponent(url)}`
    );
    if (!resp.ok) throw new Error(`TinyURL returned ${resp.status}`);
    const short = (await resp.text()).trim();
    if (short.startsWith("http")) return res.json({ short });
    res.status(502).json({ error: "Shortener returned invalid URL" });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
