import { kv } from "@vercel/kv";
import { timingSafeEqual } from "crypto";

const INDEX = "projects:index";
// quoteIds de proyectos eliminados: la importación automática de contratos no los vuelve a crear.
const IGNORED = "projects:ignored";
const parse = (v) => (typeof v === "string" ? JSON.parse(v) : v);

function authorized(req) {
  const expected = Buffer.from(process.env.PROJECTS_KEY || "");
  const given = Buffer.from(String(req.headers["x-projects-key"] || ""));
  return expected.length > 0 && expected.length === given.length && timingSafeEqual(expected, given);
}

function summary(p) {
  return {
    id: p.id,
    quoteId: p.quoteId || "",
    quoteIds: p.quoteIds || (p.quoteId ? [p.quoteId] : []),
    status: p.status,
    quoteNumber: p.quoteNumber || "",
    cliente: p.cliente?.nombre || "",
    modelo: p.presupuesto?.modelo || "",
    mt2: p.presupuesto?.mt2 || 0,
    precio: p.contrato?.precioNeto || 0,
    contratoEditado: !!p.contratoEditado,
    comuna: p.logistica?.comuna || "",
    fechaContrato: p.contrato?.fecha || "",
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export default async function handler(req, res) {
  if (!process.env.KV_REST_API_URL || !process.env.PROJECTS_KEY) {
    return res.status(501).json({ error: "Proyectos no configurado en el servidor" });
  }
  if (!authorized(req)) return res.status(401).json({ error: "Clave incorrecta" });

  const { id } = req.query;
  try {
    if (req.method === "GET") {
      if (id) {
        const p = await kv.get(`project:${id}`);
        if (!p) return res.status(404).json({ error: "Proyecto no encontrado" });
        return res.json(parse(p));
      }
      const all = (await kv.hgetall(INDEX)) || {};
      const projects = Object.values(all).map(parse).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      const ignored = Object.keys((await kv.hgetall(IGNORED)) || {});
      return res.json({ projects, ignored });
    }

    if (req.method === "POST") {
      const p = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      if (!p || !p.id) return res.status(400).json({ error: "Falta id" });
      p.updatedAt = Date.now();
      await kv.set(`project:${p.id}`, JSON.stringify(p));
      await kv.hset(INDEX, { [p.id]: JSON.stringify(summary(p)) });
      if (p.quoteId) await kv.hdel(IGNORED, p.quoteId);
      return res.json({ ok: true, updatedAt: p.updatedAt });
    }

    if (req.method === "DELETE") {
      if (!id) return res.status(400).json({ error: "Falta id" });
      const p = parse(await kv.get(`project:${id}`));
      await kv.del(`project:${id}`);
      await kv.hdel(INDEX, id);
      const ids = p?.quoteIds || (p?.quoteId ? [p.quoteId] : []);
      if (ids.length) await kv.hset(IGNORED, Object.fromEntries(ids.map((q) => [q, Date.now()])));
      return res.json({ ok: true });
    }

    return res.status(405).json({ error: "Método no permitido" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
