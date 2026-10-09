import { EXTRAS, genId } from "../data/constants";
import { cloudStorage } from "./storage";

const KEY_LS = "projects_key";
const SCAN_LS = "projects_scan_sin_contrato";
const MAX_DOCUMENTOS = 5;

export class AuthError extends Error {}

export const projectsKey = {
  get: () => { try { return localStorage.getItem(KEY_LS) || ""; } catch { return ""; } },
  set: (k) => { try { localStorage.setItem(KEY_LS, k); } catch {} },
};

async function call(method, { id, body } = {}) {
  const url = "/api/projects" + (id ? `?id=${encodeURIComponent(id)}` : "");
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", "x-projects-key": projectsKey.get() },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw new AuthError("Clave incorrecta");
  if (res.status === 404) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

export const projectsApi = {
  list: () => call("GET"),
  get: (id) => call("GET", { id }),
  save: (project) => call("POST", { body: project }),
  remove: (id) => call("DELETE", { id }),
};

export const STATUS = {
  por_cerrar: { label: "Por cerrar", bg: "#FEF3C7", text: "#92400E" },
  cerrado: { label: "Cerrado", bg: "#DCFCE7", text: "#16A34A" },
};

function esZonaIncluida(comuna) {
  if (!comuna?.region) return false;
  const r = comuna.region.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return r.includes("araucania") || r.includes("los rios");
}

function adicionales(quote) {
  const rows = Object.entries(quote.extras || {}).map(([id, v]) => {
    const def = EXTRAS.find((e) => e.id === id);
    return { nombre: def ? def.label : id, cantidad: v.qty, unidad: def ? def.unit : "un", precioUnit: v.price };
  });
  (quote.customExtras || []).forEach((ce) => {
    if (ce.name && ce.value) rows.push({ nombre: ce.name, cantidad: 1, unidad: "un", precioUnit: ce.value });
  });
  return rows;
}

export const totalAdicionales = (p) => (p.adicionales || []).reduce((s, a) => s + (a.cantidad || 0) * (a.precioUnit || 0), 0);
export const totalLogistica = (p) => (p.logistica?.incluido ? 0 : (p.logistica?.transporte || 0) + (p.logistica?.izaje || 0));

export function projectFromQuote(quote, contractData) {
  const cd = contractData || {};
  const precio = quote.totals?.precio || 0;
  const project = {
    id: genId(),
    quoteId: quote.id,
    quoteNumber: quote.quoteNumber || "",
    status: "por_cerrar",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    cliente: {
      nombre: quote.client?.name || "",
      email: quote.client?.email || "",
      telefono: quote.client?.phone || "",
      rut: cd.rut || "",
      direccion: cd.direccion || "",
      ciudad: cd.ciudad || "",
    },
    contrato: {
      fecha: cd.fechaContrato || new Date().toISOString().slice(0, 10),
      precioNeto: precio,
      notas: cd.notas || "",
    },
    presupuesto: {
      modelo: quote.modelName || "",
      mt2: quote.mt2 || 0,
      totalModulos: quote.totalModulos || 0,
      notasCliente: quote.client?.notes || "",
    },
    adicionales: adicionales(quote),
    logistica: {
      comuna: quote.comuna?.nombre || "",
      region: quote.comuna?.region || "",
      km: quote.comuna?.km || 0,
      transporte: quote.comuna?.transporte || 0,
      izaje: quote.comuna?.izaje || 0,
      incluido: quote.comuna ? esZonaIncluida(quote.comuna) : true,
    },
    // La galería se omite: puede superar el límite de 4,5 MB por request de Vercel.
    quoteSnapshot: { ...quote, customGaleria: undefined, contractData: cd },
  };
  return project;
}

export const projectIdFor = (quoteId) => "P" + quoteId;
export const tieneContrato = (cd) => !!(cd && cd.rut && cd.direccion);

// docs: { presupuestoHtml, contratoHtml } — copia exacta de lo enviado al cliente.
export function nuevoDocumento(quote, docs) {
  const nombre = `N° ${quote.quoteNumber || quote.id}${quote.versionLabel ? ` · ${quote.versionLabel}` : ""}`;
  return { id: genId(), fecha: Date.now(), quoteId: quote.id, nombre, docsVersion: 2, ...docs };
}

// Crea el proyecto o le agrega una versión nueva (puede venir de otra cotización, p. ej. "Volumen 2").
// El estado y el contrato editado en Proyectos se conservan.
export async function upsertFromQuote(quote, contractData, docs) {
  const id = quote.projectId || projectIdFor(quote.id);
  const documento = nuevoDocumento(quote, docs);
  const existente = await projectsApi.get(id);
  const nuevo = projectFromQuote(quote, contractData);
  let p;
  if (!existente) {
    p = { ...nuevo, id, quoteIds: [quote.id], documentos: [documento], contratoEditado: null };
  } else {
    p = {
      ...existente,
      quoteId: quote.id,
      quoteNumber: quote.quoteNumber || existente.quoteNumber,
      quoteIds: [...new Set([...(existente.quoteIds || [existente.quoteId]), quote.id])],
      cliente: nuevo.cliente,
      contrato: nuevo.contrato,
      presupuesto: nuevo.presupuesto,
      adicionales: nuevo.adicionales,
      logistica: nuevo.logistica,
      quoteSnapshot: nuevo.quoteSnapshot,
      documentos: [documento, ...(existente.documentos || [])].slice(0, MAX_DOCUMENTOS),
      contratoNuevoPendiente: !!existente.contratoEditado,
    };
  }
  await projectsApi.save(p);
  return p;
}

// Importa como "Por cerrar" las cotizaciones de la nube que ya tienen contrato y aún no son proyecto.
export async function importarContratosNube({ proyectos, ignored, buildDocs }) {
  const conProyecto = new Set([...proyectos.flatMap((p) => [p.quoteId, ...(p.quoteIds || [])]), ...ignored]);
  let revisadas = [];
  try { revisadas = JSON.parse(localStorage.getItem(SCAN_LS) || "[]"); } catch {}
  const cloud = await cloudStorage.listQuotes();
  const pendientes = cloud.filter((q) => q.id && !conProyecto.has(q.id) && !revisadas.includes(`${q.id}|${q.fecha}`));
  let creados = 0;
  await Promise.all(pendientes.map(async (q) => {
    const data = await cloudStorage.getQuote(q.id);
    if (!data?.quote || !tieneContrato(data.contractData)) {
      revisadas.push(`${q.id}|${q.fecha}`);
      return;
    }
    const quote = { ...data.quote, contractData: data.contractData };
    await upsertFromQuote(quote, data.contractData, buildDocs(quote, data.contractData));
    creados++;
  }));
  try { localStorage.setItem(SCAN_LS, JSON.stringify(revisadas.slice(-500))); } catch {}
  return creados;
}

