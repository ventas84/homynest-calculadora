// Distancia por carretera desde Pucón (km 0 de la planilla de comunas) a un lugar que no está en la lista.
// Busca el lugar en OpenStreetMap (Nominatim) y calcula la ruta en auto con OSRM. GET /api/distancia?lugar=Caburgua
const ORIGEN = { lat: -39.2725, lon: -71.9776 }; // Pucón
const UA = "calculadora-distancias/1.0";

async function conTiempo(url, ms = 9000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "es" }, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const sinRegion = (s) => (s || "").replace(/^Región (de la |del |de )?/i, "").replace(/ y de la Antártica Chilena$/i, "");

export default async function handler(req, res) {
  const lugar = String(req.query.lugar || "").trim().slice(0, 120);
  if (lugar.length < 3) return res.status(400).json({ error: "Escribe al menos 3 letras del lugar." });
  try {
    const q = encodeURIComponent(`${lugar}, Chile`);
    const lugares = await conTiempo(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=cl&limit=3&addressdetails=1&q=${q}`);
    if (!Array.isArray(lugares) || !lugares.length) return res.status(404).json({ error: `No encontré «${lugar}» en el mapa de Chile.` });
    const resultados = [];
    for (const l of lugares) {
      const ruta = await conTiempo(`https://router.project-osrm.org/route/v1/driving/${ORIGEN.lon},${ORIGEN.lat};${l.lon},${l.lat}?overview=false`);
      const metros = ruta?.routes?.[0]?.distance;
      if (typeof metros !== "number") continue;
      const a = l.address || {};
      resultados.push({
        nombre: l.name || lugar,
        comuna: a.town || a.city || a.municipality || a.village || "",
        region: sinRegion(a.state),
        detalle: l.display_name,
        km: Math.round(metros / 1000),
        lat: Number(l.lat), lon: Number(l.lon),
      });
    }
    if (!resultados.length) return res.status(404).json({ error: `Encontré «${lugar}», pero no pude calcular la ruta en auto desde Pucón.` });
    res.setHeader("Cache-Control", "s-maxage=2592000, stale-while-revalidate=86400");
    return res.json({ resultados });
  } catch (e) {
    return res.status(502).json({ error: "No pude consultar el mapa en este momento. Intenta de nuevo en un rato." });
  }
}
