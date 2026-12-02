import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  PRESETS, EXTRAS, DEFAULT_TERMS, DEFAULT_HEADER_TEXT, DEFAULT_VALIDEZ,
  C, B, P, font, fontHeading, fmt, fmtNum, fmtDate, SHEETS_WEBHOOK,
} from "../data/constants";
import { HomyNestLogo } from "../components/ui";
import { buscarComunaPorNombre } from "../data/comunas";
import { storage, cloudStorage } from "../lib/storage";
import FloorPlan36 from "../components/FloorPlan36";
import DocFrame, { serializarDocumento } from "../components/DocFrame";
import GaleriaSection from "../components/GaleriaSection";
import CinematicScroll from "../components/CinematicScroll";
import { useUf } from "../lib/uf";
import { projectsApi, projectsKey, projectIdFor, upsertFromQuote, AuthError } from "../lib/projects";
import LZString from "lz-string";

function escapeHTML(str) {
  if (typeof str !== "string") return String(str);
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function esZonaIncluida(comuna) {
  if (!comuna || !comuna.region) return false;
  const r = comuna.region.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return r.includes("araucania") || r.includes("los rios");
}

// UF por m² del "valor establecido llave en mano": editable en el presupuesto (módulos) o desde la calculadora (casa).
export function ufM2De(quote) {
  if (quote.quoteType === "casa") return quote.casa?.ufVenta ?? C.casaUf;
  return quote.ufM2 ?? C.modUf;
}
const fmtUf = (n) => String(n).replace(".", ",");

const ARQ_DEFAULT = "Cristóbal Letelier G. — Patente 3-4240";
const ubicacionDe = (quote) => (quote.comuna ? `${quote.comuna.nombre}, ${quote.comuna.region}` : "");

// Textos del bloque PROYECTO / tabla del presupuesto: lo editado en quote.presupuestoEdit o lo calculado.
export function textosPresupuesto(quote, info) {
  const e = quote.presupuestoEdit || {};
  return {
    titulo: e.titulo ?? info.title,
    ubicacion: e.ubicacion ?? ubicacionDe(quote),
    construccion: e.construccion ?? "Homy Nest Studio",
    arquitecto: e.arquitecto ?? ARQ_DEFAULT,
    desc1: e.desc1 ?? `${info.isCasa ? "Casa" : "Módulo"} de ${quote.mt2} m² (${info.dims})`,
    desc2: e.desc2 ?? `(${info.prog})`,
    cantidad: e.cantidad ?? "1",
    precioTabla: e.precioTabla ?? info.precioTabla,
  };
}

// "de 27.5 m²" va en negrita, como en el texto calculado.
const descHTML = (s) => escapeHTML(s).replace(/(\d+(?:[.,]\d+)?\s*m²)/, "<strong>$1</strong>");

// Sin editar se mantiene el formato original de dos líneas en los documentos.
const arquitectoHTML = (tx) => (tx.arquitecto === ARQ_DEFAULT
  ? `<div><strong>Arquitecto:</strong> Cristóbal Letelier G.</div>\n        <div style="padding-left:84px">Patente 3-4240</div>`
  : `<div><strong>Arquitecto:</strong> ${escapeHTML(tx.arquitecto)}</div>`);

const PROYECTOS_CERRADOS_URL = "https://proyectos-homynest.vercel.app";

function reconstructCompactQuote(compact) {
  const mt2 = compact.m || 18;
  const presetMt2 = [
    { id: "m18", mt2: 18 }, { id: "m22", mt2: 22.5 }, { id: "m24", mt2: 24.5 },
    { id: "m30", mt2: 30 }, { id: "m36", mt2: 36 }, { id: "m45", mt2: 45 },
    { id: "m49", mt2: 49 }, { id: "m54", mt2: 54 },
  ];
  let closest = presetMt2[0];
  for (const entry of presetMt2) {
    if (Math.abs(entry.mt2 - mt2) < Math.abs(closest.mt2 - mt2)) closest = entry;
  }
  const preset = PRESETS.find((p) => p.id === closest.id) || PRESETS[0];
  const v = preset.v;
  const items = {
    m3x6bc: v.m3x6bc || 0, m3x6b: v.m3x6b || 0, m3x6v: v.m3x6v || 0,
    m35x7bc: v.m35x7bc || 0, m35x7b: v.m35x7b || 0, m35x7v: v.m35x7v || 0,
    m3x75bc: v.m3x75bc || 0, m3x10bc: v.m3x10bc || 0, m3x15bc: v.m3x15bc || 0,
    cant50: v.cant50 || 0, val50: v.val50 || 750000,
    inclEstruct: v.inclEstruct || false, valEstruct: v.valEstruct || 800000,
    inclDescMuro: v.inclDescMuro || false, valDescMuro: v.valDescMuro || 300000,
    inclCocina: v.inclCocina || false, valCocina: v.valCocina || 380000,
    banos: v.banos || 0, valBano: v.valBano || 100000,
    inclVent: v.inclVent || false, valVent: v.valVent || 0,
    inclHoja: v.inclHoja || false, valHoja: v.valHoja || 0,
    inclApoyos: v.inclApoyos || false, valApoyo: v.valApoyo || 180000,
    cantApoyos: v.cantApoyos || 0, viaticos: v.viaticos || 0,
  };
  const totalModulos = items.m3x6bc + items.m3x6b + items.m3x6v
    + items.m35x7bc + items.m35x7b + items.m35x7v
    + items.m3x75bc + items.m3x10bc + items.m3x15bc;
  let comuna = null;
  if (compact.k != null) {
    comuna = {
      nombre: compact.l || "", km: compact.k,
      region: compact.r || "", transporte: compact.tr || 0, izaje: compact.iz || 500000,
    };
  } else if (compact.l) {
    const found = buscarComunaPorNombre(compact.l);
    if (found) comuna = found;
  }
  const zonaInc = comuna ? esZonaIncluida(comuna) : false;
  const totalLog = comuna ? (zonaInc ? 0 : (comuna.transporte + comuna.izaje)) : 0;
  return {
    id: "WA" + Date.now().toString(36).toUpperCase(),
    createdAt: Date.now(),
    client: { name: compact.n || "" },
    preset: preset.id,
    modelName: preset.label + " — " + preset.sub,
    totalModulos: totalModulos || 1,
    mt2: closest.mt2,
    items,
    comuna,
    totals: { precio: compact.p || preset.precio || v.precio, totalLog },
  };
}

function boldHeaderHTML(text) {
  let s = escapeHTML(text);
  s = s.replace(/(&quot;llave en mano&quot;|"llave en mano")/gi, '<strong>"llave en mano"</strong>');
  s = s.replace(/(\d+[,,]?\d*\s*UF)/gi, "<strong>$1</strong>");
  return s;
}

function BoldHeaderText({ text }) {
  const parts = [];
  let rest = text;
  const patterns = [
    { re: /"llave en mano"/i, bold: true },
    { re: /\d+[,]?\d*\s*UF/i, bold: true },
  ];
  let key = 0;
  while (rest.length > 0) {
    let earliest = null;
    let earliestIdx = rest.length;
    let matchStr = "";
    for (const p of patterns) {
      const m = rest.match(p.re);
      if (m && m.index < earliestIdx) {
        earliest = p;
        earliestIdx = m.index;
        matchStr = m[0];
      }
    }
    if (!earliest) { parts.push(rest); break; }
    if (earliestIdx > 0) parts.push(rest.slice(0, earliestIdx));
    parts.push(<strong key={key++}>{matchStr}</strong>);
    rest = rest.slice(earliestIdx + matchStr.length);
  }
  return <>{parts}</>;
}

// Cotización sin módulos (terrazas, empalmes, etc.): la tabla lista cada partida.
export const esAdicionales = (quote) => quote.quoteType === "adicionales";
const totalPartidas = (quote) => (quote.partidas || []).reduce((s, p) => s + Math.round((p.cantidad || 0) * (p.precioUnit || 0)), 0);

// Columna izquierda del encabezado verde de los documentos.
function cabeceraHTML(quote, ufVal) {
  if (esAdicionales(quote)) return `<div><strong>Presupuesto de proyectos adicionales</strong></div>\n<div>Valores netos (+ IVA).</div>`;
  return `<div>Valor establecido <strong>"llave en mano"</strong></div>\n<div>de <strong>${fmtUf(ufM2De(quote))} UF</strong> por metro cuadrado.</div>\n<div>UF al día: ${fmt(ufVal)}</div>`;
}

const CLASES_TD = { desc: 'class="td-desc"', qty: 'class="td-qty"', price: 'class="td-price"' };

// Filas de la tabla DESCRIPCIÓN / CANTIDAD / PRECIO NETO. attrs: atributos de cada <td> según el documento.
function filasTablaHTML(quote, tx, attrs) {
  const fila = (desc, cant, precio) => `<tr><td ${attrs.desc}>${desc}</td><td ${attrs.qty}>${cant}</td><td ${attrs.price}>${precio}</td></tr>`;
  if (!esAdicionales(quote)) return fila(`${descHTML(tx.desc1)}<br>${escapeHTML(tx.desc2)}`, escapeHTML(tx.cantidad), fmt(tx.precioTabla));
  return (quote.partidas || []).map((p) => fila(
    escapeHTML(p.nombre).replace(/\r?\n/g, "<br>"),
    escapeHTML(`${String(p.cantidad).replace(".", ",")} ${p.unidad || ""}`.trim()),
    fmt(Math.round((p.cantidad || 0) * (p.precioUnit || 0))),
  )).join("");
}

function projectInfo(quote, liveUf) {
  const ufVal = liveUf || C.uf;
  const items = quote.items || {};
  if (esAdicionales(quote)) {
    return { isAdic: true, title: (quote.modelName || "Proyectos adicionales").toUpperCase(), dims: "", prog: "", precioTabla: totalPartidas(quote) };
  }
  const isCasa = quote.quoteType === "casa" && quote.casa;
  const totalMod = quote.totalModulos || 1;
  const mt2 = quote.mt2 || 0;

  if (isCasa) {
    const precioTabla = mt2 * ufM2De(quote) * ufVal;
    return {
      isCasa: true,
      title: `CASA DE ${mt2} METROS CUADRADOS`,
      dims: quote.casa.dims,
      prog: quote.casa.prog,
      precioTabla: Math.max(precioTabla, quote.totals.precio),
    };
  }

  const n3x6 = (items.m3x6bc || 0) + (items.m3x6b || 0) + (items.m3x6v || 0);
  const n35x7 = (items.m35x7bc || 0) + (items.m35x7b || 0) + (items.m35x7v || 0);
  let dims;
  if (n3x6 > 0 && n35x7 === 0) {
    const ext = items.cant50 ? items.cant50 * 0.5 : (items.incl150 ? 1.5 : 0);
    const len = n3x6 * 6 + ext;
    dims = `3 x ${len % 1 === 0 ? len : String(len).replace(".", ",")} mt`;
  } else if (n35x7 > 0 && n3x6 === 0) {
    const len = n35x7 * 7;
    dims = `3,5 x ${len} mt`;
  } else {
    dims = `${mt2} m²`;
  }

  const banos = items.banos || 0;
  const prog = `${totalMod > 1 ? totalMod : 1} dormitorio${totalMod > 1 ? "s" : ""}, ${banos} baño${banos !== 1 ? "s" : ""}, living-comedor-cocina`;
  const dimsUp = dims.replace(/ x /i, "X").toUpperCase();
  const title = `${totalMod} MÓDULO${totalMod > 1 ? "S" : ""}, ${mt2} M² (${dimsUp})`;
  const precioTabla = mt2 * ufM2De(quote) * ufVal;

  return { isCasa: false, title, dims, prog, precioTabla: Math.max(precioTabla, quote.totals.precio) };
}

function buildStandaloneHTML(quote, liveUf) {
  const t = quote.totals;
  const ufVal = liveUf || C.uf;
  const info = projectInfo(quote, ufVal);
  const tx = textosPresupuesto(quote, info);
  const headerLine = `Valor establecido "llave en mano" de ${fmtUf(ufM2De(quote))} UF por metro cuadrado. UF al día: ${fmt(ufVal)}`;
  const clientLoc = quote.comuna ? `${escapeHTML(quote.comuna.nombre)}, ${escapeHTML(quote.comuna.region)}` : "";

  const termsHTML = quote.terms.map((term) => `<li>${escapeHTML(term)}</li>`).join("");

  const extrasActive = quote.extras ? Object.entries(quote.extras) : [];
  const customActive = (quote.customExtras || []).filter((ce) => ce.name);
  const adicTotal = extrasActive.reduce((s, [, v]) => s + v.qty * v.price, 0) + customActive.reduce((s, ce) => s + (ce.value || 0), 0);
  const extrasHTML = extrasActive.length + customActive.length > 0
    ? `<div class="extras-box">
        <div class="section-title">ADICIONALES PROYECTO (COTIZACIÓN APARTE)</div>
        ${extrasActive.map(([id, v]) => {
          const def = EXTRAS.find((e) => e.id === id);
          return def ? `<div class="extras-row"><span>${escapeHTML(def.label)} — ${v.qty} ${escapeHTML(def.unit)}</span><span class="extras-price">${fmt(v.qty * v.price)} + IVA</span></div>` : "";
        }).join("")}
        ${customActive.map((ce) => `<div class="extras-row"><span>${escapeHTML(ce.name)}</span><span class="extras-price">${fmt(ce.value || 0)} + IVA</span></div>`).join("")}
        <div class="extras-total"><span>Total adicionales proyecto</span><span>${fmt(adicTotal)} + IVA</span></div>
        <div class="note">* Estos ítems se cotizan por separado del presupuesto principal.</div>
      </div>`
    : "";

  const zonaInc = esZonaIncluida(quote.comuna);
  const logHTML = quote.comuna && !esAdicionales(quote)
    ? zonaInc
      ? `<div class="logistics-box">
          <div class="section-title">LOGÍSTICA — ${escapeHTML(quote.comuna.nombre)}, ${escapeHTML(quote.comuna.region)}</div>
          <div class="log-row"><span>Distancia</span><span>${fmtNum(quote.comuna.km)} km</span></div>
          <div class="log-divider"></div>
          <div class="log-row total"><span>Transporte e izaje</span><span style="color:#16A34A;font-weight:700">Incluido</span></div>
          <div class="note">* Envío e instalación incluida para las regiones de la Araucanía y Los Ríos.</div>
        </div>`
      : `<div class="logistics-box">
          <div class="section-title">LOGÍSTICA — ${escapeHTML(quote.comuna.nombre)}, ${escapeHTML(quote.comuna.region)}</div>
          <div class="log-row"><span>Distancia</span><span>${fmtNum(quote.comuna.km)} km</span></div>
          <div class="log-row"><span>Transporte</span><span>${fmt(quote.comuna.transporte)}</span></div>
          <div class="log-row"><span>Izaje</span><span>${fmt(quote.comuna.izaje)}</span></div>
          <div class="log-divider"></div>
          <div class="log-row total"><span>Total logística</span><span>${fmt(t.totalLog)}</span></div>
          <div class="note">* Valor de logística cotizado aparte, no incluido en el precio oferta.</div>
        </div>`
    : "";

  const notesHTML = quote.client.notes
    ? `<div class="notes-box"><div class="section-title">NOTAS DEL PROYECTO</div><div>${escapeHTML(quote.client.notes).replace(/\n/g, "<br>")}</div></div>`
    : "";

  const descLabel = info.isCasa ? "Casa" : "Módulo";

  return `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cotización N° ${escapeHTML(String(quote.quoteNumber || quote.id))} — HomyNest</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700&family=Poppins:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Open Sans',-apple-system,sans-serif;background:#F5F1E8;padding:24px 16px;color:#1A1A1A;line-height:1.4;min-height:100vh}
.container{max-width:820px;margin:0 auto;background:#fff;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.1)}
.green-header{background:#2A4A47;color:#fff;padding:36px 44px 30px}
.brand-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px}
.brand{display:flex;align-items:center;gap:14px;font-size:28px;font-weight:800;letter-spacing:-.02em}
.web{font-size:22px;font-weight:700}
.header-divider{height:1px;background:rgba(255,255,255,.2);margin:0 0 22px}
.header-cols{display:flex;justify-content:space-between;gap:20px;align-items:flex-start}
.header-text{flex:1 1 auto;font-size:13px;line-height:1.6}
.header-meta{flex-shrink:0;text-align:right;font-size:13px;line-height:1.8}
.body{padding:48px 44px}
.project-row{margin-bottom:14px}
.project-label{font-size:12px;letter-spacing:.1em;color:#1A1A1A;font-weight:800}
.project-name{font-size:21px;font-weight:900;color:#1A1A1A;letter-spacing:-.01em}
.project-details{font-size:14px;color:#444;line-height:1.9}
.table-sep{height:1px;background:#1A1A1A;margin:20px 0 24px}
.budget-table{margin-bottom:0}
.budget-table table{width:100%;border-collapse:collapse}
.budget-table th{padding:10px 8px;font-size:11px;letter-spacing:.1em;color:#1A1A1A;font-weight:800;text-transform:uppercase;border-bottom:2px solid #1A1A1A}
.th-desc{text-align:left}
.th-qty{text-align:center;width:100px}
.th-price{text-align:right;width:140px}
.budget-table td{padding:16px 8px}
.td-desc{line-height:1.6;color:#1A1A1A;font-size:14px}
.td-qty{text-align:center;color:#1A1A1A;font-size:14px}
.td-price{text-align:right;font-weight:400;color:#1A1A1A;font-size:14px;white-space:nowrap}
.price-section{text-align:center;margin:40px 0 40px;padding:0}
.price-line{height:3px;background:linear-gradient(90deg,#2A4A47 0%,#5AC57E 50%,#2A4A47 100%);margin-bottom:36px}
.price-text{font-size:28px;font-weight:900;color:#1A1A1A;letter-spacing:.02em;white-space:nowrap}
.price-text .neto{font-size:15px;font-weight:700;margin-left:4px;vertical-align:baseline}
.terms-sep{height:1px;background:#ccc;margin:0 0 24px}
.terms{margin-bottom:28px}
.terms-title{font-size:14px;font-weight:800;color:#1A1A1A;letter-spacing:.04em;margin-bottom:16px;text-decoration:underline}
.terms ul{padding-left:22px;list-style-type:disc}
.terms li{font-size:13px;line-height:1.7;margin-bottom:6px}
.section-title{font-size:11px;letter-spacing:.14em;color:#2A4A47;font-weight:800;text-transform:uppercase;margin-bottom:12px}
.extras-box{border:1.5px dashed #FBBF24;border-radius:12px;padding:18px 20px;background:#F5F1E8;margin-bottom:32px}
.extras-row{display:flex;justify-content:space-between;align-items:baseline;padding:7px 0;border-bottom:1px dashed #E5E5E5;font-size:13px}
.extras-price{font-weight:600;white-space:nowrap}
.extras-total{border-top:1px solid #E5E5E5;margin-top:12px;padding-top:10px;display:flex;justify-content:space-between;font-weight:700;font-size:14px}
.logistics-box{border:1.5px dashed #2A4A47;border-radius:12px;padding:18px 20px;background:#F5F1E8;margin-bottom:32px}
.log-row{display:flex;justify-content:space-between;font-size:13px;padding:5px 0}
.log-row.total{font-weight:700;font-size:14px}
.log-divider{height:1px;background:#E5E5E5;margin:8px 0}
.note{font-size:11px;color:#666;margin-top:12px;font-style:italic}
.notes-box{background:#F5F1E8;border-left:4px solid #2A4A47;padding:16px 18px;border-radius:8px;margin-bottom:28px;font-size:13px;line-height:1.6}
.reveal{opacity:0;transform:translateY(20px);transition:opacity .6s ease,transform .6s ease}
.reveal.in{opacity:1;transform:translateY(0)}
.green-header{-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media print{body{background:#fff;padding:0}.container{box-shadow:none}.reveal{opacity:1!important;transform:none!important}}
@media(max-width:640px){body{padding:0}.body{padding:32px 20px}.green-header{padding:26px 20px 22px}.price-text{font-size:22px}.project-name{font-size:18px}}
</style></head>
<body>
<div class="container">
  <div class="green-header">
    <div class="brand-row">
      <div class="brand">
        <svg width="48" height="48" viewBox="0 0 1024 816" fill="#fff" xmlns="http://www.w3.org/2000/svg">
          <path d="M237.639,690C237.633,668.003,237.537,646.505,237.707,625.01C237.737,621.146,236.469,619.396,232.755,618.428C202.483,610.537,175.248,596.397,151.247,576.543C123.323,553.444,102.507,524.746,88.651,491.245C83.57,478.959,80.421,466.008,77.803,452.907C74.688,437.326,73.998,421.659,73.927,405.865C73.906,401.068,75.492,399.622,80.29,399.638C130.449,399.807,180.609,399.769,230.768,399.774C237.608,399.774,237.627,399.738,237.627,392.939C237.625,292.453,237.614,191.967,237.631,91.481C237.632,89.02,237.217,86.502,238.276,83.693C245.198,83.816,251.895,85.786,258.654,87.024C296.424,93.941,334.166,101.016,371.896,108.149C417.965,116.859,464.001,125.736,510.072,134.433C552.714,142.483,595.383,150.383,638.038,158.364C688.541,167.812,739.041,177.282,789.546,186.728C797.117,188.144,797.143,188.106,797.144,196.066C797.145,261.557,797.136,327.048,797.136,392.538C797.137,399.744,797.156,399.756,804.2,399.756C853.859,399.756,903.519,399.748,953.179,399.748C960.219,399.747,960.058,399.766,960.286,406.936C961.195,435.618,955.904,463.267,945.48,489.82C933.318,520.798,914.543,547.331,890.057,570.01C868.798,589.701,843.931,603.055,817.317,613.597C812.391,615.548,807.166,616.819,801.994,618.047C798.235,618.938,797.051,620.882,797.066,624.705C797.2,657.7,797.144,690.696,797.148,723.691C797.149,731.345,797.155,731.346,789.432,731.349C783.766,731.351,778.1,731.36,772.434,731.345C765.917,731.328,765.875,731.284,765.874,724.533C765.87,692.204,765.874,659.875,765.869,627.546C765.868,620.266,765.856,620.25,758.383,620.25C597.239,620.244,436.095,620.241,274.951,620.241C268.345,620.241,268.318,620.258,268.314,626.792C268.299,659.288,268.304,691.783,268.29,724.279C268.287,731.33,268.265,731.336,261.047,731.345C254.882,731.352,248.711,731.203,242.552,731.395C238.907,731.508,237.532,730.187,237.58,726.485C237.734,714.492,237.639,702.495,237.639,690ZM747.499,399.764C751.832,399.761,756.179,399.543,760.494,399.816C764.646,400.079,765.941,398.5,765.934,394.376C765.83,335.877,765.825,277.377,765.945,218.878C765.953,214.854,764.369,213.243,760.717,212.565C731.783,207.192,702.862,201.746,673.937,196.329C638.306,189.655,602.668,183.016,567.044,176.307C533.548,169.998,500.069,163.597,466.575,157.275C430.146,150.398,393.707,143.577,357.276,136.709C330.313,131.626,303.38,126.372,276.382,121.483C268.449,120.047,268.303,118.105,268.304,128.281C268.31,216.447,268.31,304.613,268.313,392.779C268.314,399.777,268.319,399.781,275.503,399.781C432.502,399.775,589.501,399.769,747.499,399.764ZM765.883,560.5C765.891,519.502,765.906,478.504,765.899,437.506C765.898,431.212,765.609,430.928,759.511,430.928C598.018,430.917,436.525,430.913,275.032,430.915C268.323,430.915,268.292,430.953,268.292,437.531C268.292,486.362,268.3,535.193,268.338,584.025C268.339,585.621,267.809,587.371,269.422,589.118C270.622,589.118,272.104,589.117,273.585,589.118C349.572,589.121,425.559,589.127,501.546,589.128C571.043,589.128,640.54,589.127,710.037,589.118C726.203,589.116,742.368,589.086,758.534,589.057C765.847,589.045,765.857,589.032,765.874,581.499C765.89,574.833,765.88,568.166,765.883,560.5ZM237.633,522.5C237.634,495.844,237.638,469.187,237.634,442.531C237.632,430.895,237.625,430.915,226.298,430.916C188.479,430.921,150.66,430.897,112.841,430.934C110.603,430.937,108.179,430.281,105.833,432.208C110.402,472.588,126.282,508.199,154.085,537.744C176.736,561.814,204.513,578.522,237.632,588.308C237.632,565.982,237.632,544.741,237.633,522.5ZM797.13,566.5C797.13,573.394,797.13,580.288,797.13,586.567C799.205,587.702,800.154,587.263,801.087,586.958C835.099,575.825,864.238,557.029,887.206,529.642C909.486,503.074,922.941,472.193,927.803,437.721C928.76,430.943,928.791,430.929,921.739,430.927C882.605,430.919,843.472,430.919,804.339,430.921C797.133,430.921,797.102,430.932,797.102,438.109C797.103,480.572,797.119,523.036,797.13,566.5Z"/>
        </svg>
        <span>HomyNest</span>
      </div>
      <div class="web">www.homynest.cl</div>
    </div>
    <div class="header-divider"></div>
    <div class="header-cols">
      <div class="header-text">
        ${cabeceraHTML(quote, ufVal)}
      </div>
      <div class="header-meta">
        <div><strong>Fecha:</strong> ${escapeHTML(fmtDate(quote.createdAt))}</div>
        <div><strong>Validez:</strong> ${escapeHTML(quote.validez)}</div>
      </div>
    </div>
  </div>
  <div class="body">
    <div class="project reveal">
      <div class="project-row">
        <span class="project-label">PROYECTO:</span>
        <span class="project-name">${escapeHTML(tx.titulo)}</span>
      </div>
      <div class="project-details">
        <div><strong>Cliente:</strong> ${escapeHTML(quote.client.name)}</div>
        ${tx.ubicacion ? `<div><strong>Ubicación:</strong> ${escapeHTML(tx.ubicacion)}</div>` : ""}
        <div><strong>Construcción:</strong> ${escapeHTML(tx.construccion)}</div>
        ${arquitectoHTML(tx)}
      </div>
    </div>
    <div class="table-sep"></div>
    <div class="budget-table reveal">
      <table>
        <thead><tr><th class="th-desc">DESCRIPCIÓN</th><th class="th-qty">CANTIDAD</th><th class="th-price">PRECIO NETO</th></tr></thead>
        <tbody>${filasTablaHTML(quote, tx, CLASES_TD)}</tbody>
      </table>
    </div>
    <div class="price-section reveal">
      <div class="price-line"></div>
      <div class="price-text">PRECIO OFERTA :&nbsp;&nbsp; ${fmt(t.precio)} <span class="neto">NETO</span></div>
    </div>
    <div class="terms-sep"></div>
    <div class="terms reveal">
      <div class="terms-title">TÉRMINOS Y CONDICIONES</div>
      <ul>${termsHTML}</ul>
    </div>
    ${extrasHTML}
    ${logHTML}
    ${notesHTML}
  </div>
</div>
<script>
const io=new IntersectionObserver(e=>{e.forEach(el=>{if(el.isIntersecting){el.target.classList.add('in');io.unobserve(el.target)}})},{threshold:.15});
document.querySelectorAll('.reveal').forEach(el=>io.observe(el));
setTimeout(()=>{document.querySelectorAll('.reveal').forEach(el=>el.classList.add('in'))},800);
</script>
</body></html>`;
}

function formatFechaContrato(dateStr) {
  const meses = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const d = new Date(dateStr + "T12:00:00");
  return `${d.getDate()} de ${meses[d.getMonth()]} de ${d.getFullYear()}`;
}

function buildContractNotaTransporte(quote) {
  if (!quote.comuna) return "Incluye transporte e instalación para zona indicada en presupuesto.";
  const zona = quote.comuna.nombre;
  if (esZonaIncluida(quote.comuna)) {
    return `Incluye transporte e instalación para zona de ${zona}.`;
  }
  return `No incluye transporte e instalación. Zona de ${zona} fuera de cobertura incluida (cotizar aparte).`;
}

function getModelPosters(quote) {
  const BASE = "https://homynest-calculadora.vercel.app/fotos/";
  const mt2 = quote.mt2 || 36;
  if (mt2 <= 25) return [`${BASE}m22-exterior.png`, `${BASE}m54-exterior.png`, `${BASE}m54-terraza.png`];
  if (mt2 <= 40) return [`${BASE}m36-exterior.png`, `${BASE}m54-exterior.png`, `${BASE}m54-terraza.png`];
  if (mt2 <= 52) return [`${BASE}m50-exterior.png`, `${BASE}m54-exterior.png`, `${BASE}m54-terraza.png`];
  return [`${BASE}m54-exterior.png`, `${BASE}m54-nocturno.png`, `${BASE}m54-terraza.png`];
}

export const buildProjectDocs = (quote, contractData, liveUf) => ({
  presupuestoHtml: buildFullDocumentHTML(quote, contractData, liveUf, "presupuesto"),
  contratoHtml: buildFullDocumentHTML(quote, contractData, liveUf, "contrato"),
});

const MESES_NUM = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const sinTildes = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const entero = (s) => (s == null ? null : parseInt(String(s).replace(/\D/g, ""), 10) || null);
const pad2 = (n) => String(n).padStart(2, "0");

// Datos estructurados para la plataforma de proyectos cerrados (formato en MENSAJE_CALCULADORA.md).
// Se leen del texto final de los documentos —incluido el contrato editado— y, si no aparecen, de la cotización.
export function buildDatosProyecto(quote, contractData, presupuestoHtml, contratoHtml) {
  const cd = contractData || {};
  const parse = (html) => new DOMParser().parseFromString(html || "", "text/html");
  const presDoc = parse(presupuestoHtml);
  const contDoc = parse(contratoHtml);
  const plano = (d) => d.body.textContent.replace(/\s+/g, " ");
  const pt = plano(presDoc);
  const ct = plano(contDoc);
  const grupo = (re, t) => t.match(re)?.[1] ?? null;

  const fc = ct.match(/a (\d{1,2}) de ([a-záéíóú]+) de (\d{4})/i);
  const mes = fc && MESES_NUM[fc[2].toLowerCase()];
  const fechaContrato = mes ? `${fc[3]}-${pad2(mes)}-${pad2(fc[1])}` : cd.fechaContrato || null;

  const rut = grupo(/cédula de identidad N°\s*(\d[\d.]*-[\dkK])/, ct) || cd.rut || null;
  const domTexto = grupo(/domiciliado\/a para estos efectos en\s*(.+?),\s*en adelante/, ct);
  const domicilio = domTexto && !/^_+$/.test(domTexto) ? domTexto.trim() : cd.direccion || null;

  const frases = [...contDoc.querySelectorAll("li, p"), ...presDoc.querySelectorAll("li, p")]
    .map((e) => sinTildes(e.textContent.replace(/\s+/g, " ").trim().toLowerCase()));
  const incluye = (re) => {
    for (const f of frases) {
      if (!re.test(f)) continue;
      if (/^no (incluye|considera)/.test(f)) return false;
      if (/^(incluye|considera|presupuesto considerado con)/.test(f)) return true;
    }
    return null;
  };

  const info = projectInfo(quote);
  const n = quote.totalModulos || 0;
  const medidas = (info.dims || "").replace(/\s*mt$/i, "").replace(/\s*x\s*/i, "×");
  const descripcion = info.isCasa ? `Casa ${medidas}` : `${n} módulo${n === 1 ? "" : "s"} ${medidas}`;

  const adicionales = (quote.customExtras || [])
    .filter((ce) => ce.name && (ce.value || 0) > 1000 && !/no considerado/i.test(ce.name))
    .map((ce) => ({ nombre: ce.name.trim(), monto: Math.round(ce.value), conIva: true }));
  const adicionalesProyecto = Object.entries(quote.extras || {}).map(([id, v]) => {
    const def = EXTRAS.find((e) => e.id === id);
    const detalle = def && !(v.qty === 1 && def.unit === "un") ? ` — ${v.qty} ${def.unit}` : "";
    return { nombre: (def ? def.label : id) + detalle, monto: Math.round(v.qty * v.price), conIva: true };
  });

  return {
    version: 1,
    codigo: quote.id || null,
    fechaPresupuesto: quote.createdAt ? new Date(quote.createdAt).toLocaleDateString("sv-SE", { timeZone: "America/Santiago" }) : null,
    fechaContrato,
    cliente: {
      nombre: quote.client?.name || null,
      rut,
      genero: null,
      domicilio,
      telefono: quote.client?.phone || null,
      email: quote.client?.email || null,
    },
    proyecto: {
      m2: quote.mt2 ?? null,
      cantidadModulos: n || null,
      descripcion,
      ubicacion: quote.comuna?.nombre || null,
      kmTraslado: quote.comuna?.km ?? null,
    },
    montos: {
      modulosNeto: entero(grupo(/suma única y total de\s*\$\s*([\d.]+)/, ct)) ?? entero(grupo(/PRECIO OFERTA\s*:\s*\$\s*([\d.]+)/i, pt)) ?? quote.totals?.precio ?? null,
      adicionales,
      adicionalesProyecto,
    },
    plazos: {
      diasHabilesPresupuesto: entero(grupo(/(\d+)\s*días hábiles/i, pt)),
      diasHabilesContrato: entero(grupo(/instalación en\s*(\d+)\s*días hábiles/i, ct) ?? grupo(/(\d+)\s*días hábiles/i, ct)),
    },
    pagos: {
      reservaDiseno: entero(grupo(/reserva de diseño y planificación será de\s*\$\s*([\d.]+)/i, ct)),
      reservaCupo: entero(grupo(/reserva de cupo para fabricación será de\s*\$\s*([\d.]+)/i, ct)),
      anticipoPct: entero(grupo(/anticipo será de un\s*(\d+)\s*%/i, ct)),
      ventanasPct: entero(grupo(/(\d+)\s*%\s*una vez instaladas las ventanas/i, ct)),
      entregaPct: entero(grupo(/(\d+)\s*%\s*saliendo los módulos/i, ct)),
    },
    incluye: {
      fundaciones: incluye(/fundacion/),
      transporteEInstalacion: incluye(/(transporte|envio) e instalacion/),
      fosa: incluye(/fosa/),
      empalmeElectrico: incluye(/empalme electrico/),
      empalmeAgua: incluye(/empalme (a red de |de )?agua/),
      terraza: incluye(/terraza/),
    },
  };
}

const NOMBRES_MODULO = {
  m3x6bc: "Módulo 3×6 con baño y cocina", m3x6b: "Módulo 3×6 con baño", m3x6v: "Módulo 3×6 vacío",
  m35x7bc: "Módulo 3,5×7 con baño y cocina", m35x7b: "Módulo 3,5×7 con baño", m35x7v: "Módulo 3,5×7 vacío",
  m3x75bc: "Módulo 3×7,5 con baño y cocina", m3x10bc: "Módulo 3×10 con baño y cocina", m3x15bc: "Módulo 3×15 con baño y cocina",
};

// Costos internos de la calculadora para pagar a proveedores. Solo para el archivo "proyecto-cerrado-…", nunca para el cliente.
export function buildCostos(quote) {
  const it = quote.items;
  // Las cotizaciones de casa guardan items: {} (no lo omiten).
  if (!it || quote.quoteType === "casa" || esAdicionales(quote)) return null;
  const b = quote.totals?.breakdown || {};
  const r = (n) => (n == null ? null : Math.round(n));
  return {
    modulos: Object.keys(NOMBRES_MODULO)
      .filter((k) => (it[k] || 0) > 0)
      .map((k) => ({ nombre: NOMBRES_MODULO[k], cantidad: it[k], costoUnitario: C[k] })),
    fabricacion: r(b.fabricacion),
    add50: { cantidad: it.cant50 || 0, total: r(b.add50) || 0 },
    estructuraVentanal: r(b.estruct),
    descuentoMuroVacio: r(b.descMuro),
    cocina: r(b.cocina),
    banos: { cantidad: it.banos || 0, total: r(b.banos) || 0 },
    ventanas: r(b.ventanas),
    hojalateria: r(b.hojalateria),
    apoyos: { cantidad: it.inclApoyos ? it.cantApoyos || 0 : 0, total: r(b.apoyos) || 0 },
    viaticos: r(b.viaticos),
    izaje: r(quote.comuna?.izaje),
    transporte: r(quote.comuna?.transporte),
    maripiTraslado: r(quote.comuna?.maripi),
    extras: Object.entries(quote.extras || {}).map(([id, v]) => {
      const def = EXTRAS.find((e) => e.id === id);
      return { id, nombre: def ? def.label : id, cantidad: v.qty, unidad: def ? def.unit : "un", precioUnitario: Math.round(v.price), total: Math.round(v.qty * v.price) };
    }),
  };
}

const DATOS_RE = /<script type="application\/json" id="homynest-datos">[\s\S]*?<\/script>\s*/;

// Bloque invisible: no altera lo que se ve. "<" se escapa para que el JSON no pueda cerrar el <script>.
export function conDatosProyecto(html, datos) {
  const json = JSON.stringify(datos, null, 2).replace(/</g, "\\u003c");
  const bloque = `<script type="application/json" id="homynest-datos">\n${json}\n</script>\n`;
  const limpio = html.replace(DATOS_RE, "");
  const i = limpio.lastIndexOf("</body>");
  return i >= 0 ? limpio.slice(0, i) + bloque + limpio.slice(i) : limpio + bloque;
}

// Documentos para Proyectos: si el contrato se editó en la cotización, se usa esa versión.
export function docsParaProyecto(quote, contractData, liveUf) {
  const docs = buildProjectDocs(quote, contractData, liveUf);
  if (quote.contratoEditado?.html) docs.contratoHtml = quote.contratoEditado.html;
  return docs;
}

// Presupuesto + contrato en un solo HTML. Con contrato editado, inserta su sección en el presupuesto (mismos estilos).
function documentoCompleto(quote, contractData, liveUf) {
  if (!quote.contratoEditado?.html) return buildFullDocumentHTML(quote, contractData, liveUf);
  const pres = buildFullDocumentHTML(quote, contractData, liveUf, "presupuesto");
  const sec = new DOMParser().parseFromString(quote.contratoEditado.html, "text/html").querySelector(".contract-section");
  if (!sec) return pres;
  sec.style.marginTop = "";
  if (!sec.getAttribute("style")) sec.removeAttribute("style");
  const i = pres.lastIndexOf("<script>");
  return pres.slice(0, i) + sec.outerHTML + "\n" + pres.slice(i);
}

// parte: "todo" | "presupuesto" | "contrato"
export function buildFullDocumentHTML(quote, contractData, liveUf, parte = "todo") {
  const conPresupuesto = parte !== "contrato";
  const conContrato = parte !== "presupuesto";
  const t = quote.totals;
  const info = projectInfo(quote, liveUf);
  const tx = textosPresupuesto(quote, info);
  const ufVal = liveUf || C.uf;
  const clientName = quote.client.name || "";
  const precio = t.precio;
  const clientLoc = quote.comuna ? `${escapeHTML(quote.comuna.nombre)}, ${escapeHTML(quote.comuna.region)}` : "";
  const zonaInc = quote.comuna ? esZonaIncluida(quote.comuna) : false;
  const descLabel = info.isCasa ? "Casa" : "Módulo";
  const termsHTML = (quote.terms || DEFAULT_TERMS).map((term) => `<li>${escapeHTML(term)}</li>`).join("");
  const posters = getModelPosters(quote);

  const extrasActive = quote.extras ? Object.entries(quote.extras) : [];
  const extrasTotal = extrasActive.reduce((s, [, v]) => s + v.qty * v.price, 0);
  const customActive = (quote.customExtras || []).filter((ce) => ce.name);
  const adicTotal = extrasTotal + customActive.reduce((s, ce) => s + (ce.value || 0), 0);
  const extrasHTML = extrasActive.length + customActive.length > 0
    ? `<div class="extras-box">
        <div class="section-title">ADICIONALES PROYECTO (COTIZACIÓN APARTE)</div>
        ${extrasActive.map(([id, v]) => {
          const def = EXTRAS.find((e) => e.id === id);
          return def ? `<div class="extras-row"><span>${escapeHTML(def.label)} — ${v.qty} ${escapeHTML(def.unit)}</span><span class="extras-price">${fmt(v.qty * v.price)} + IVA</span></div>` : "";
        }).join("")}
        ${customActive.map((ce) => `<div class="extras-row"><span>${escapeHTML(ce.name)}</span><span class="extras-price">${fmt(ce.value || 0)} + IVA</span></div>`).join("")}
        <div class="extras-total"><span>Total adicionales proyecto</span><span>${fmt(adicTotal)} + IVA</span></div>
        <div class="note">* Estos ítems se cotizan por separado del presupuesto principal.</div>
      </div>` : "";

  const logHTML = quote.comuna && !esAdicionales(quote)
    ? zonaInc
      ? `<div class="logistics-box">
          <div class="section-title">LOGÍSTICA — ${escapeHTML(quote.comuna.nombre)}, ${escapeHTML(quote.comuna.region)}</div>
          <div class="log-row"><span>Distancia</span><span>${fmtNum(quote.comuna.km)} km</span></div>
          <div class="log-divider"></div>
          <div class="log-row total"><span>Transporte e izaje</span><span style="color:#16A34A;font-weight:700">Incluido</span></div>
          <div class="note">* Envío e instalación incluida para las regiones de la Araucanía y Los Ríos.</div>
        </div>`
      : `<div class="logistics-box">
          <div class="section-title">LOGÍSTICA — ${escapeHTML(quote.comuna.nombre)}, ${escapeHTML(quote.comuna.region)}</div>
          <div class="log-row"><span>Distancia</span><span>${fmtNum(quote.comuna.km)} km</span></div>
          <div class="log-row"><span>Transporte</span><span>${fmt(quote.comuna.transporte)}</span></div>
          <div class="log-row"><span>Izaje</span><span>${fmt(quote.comuna.izaje)}</span></div>
          <div class="log-divider"></div>
          <div class="log-row total"><span>Total logística</span><span>${fmt(t.totalLog)}</span></div>
          <div class="note">* Valor de logística cotizado aparte, no incluido en el precio oferta.</div>
        </div>` : "";

  const notesHTML = quote.client.notes
    ? `<div class="notes-box"><div class="section-title">NOTAS DEL PROYECTO</div><div>${escapeHTML(quote.client.notes).replace(/\n/g, "<br>")}</div></div>` : "";

  const cd = contractData || {};
  const cRut = cd.rut || "xx.xxx.xxx-x";
  const cDir = cd.direccion || "________________________";
  const cCiudad = cd.ciudad || "Pucón";
  const cFecha = cd.fechaContrato ? formatFechaContrato(cd.fechaContrato) : formatFechaContrato(new Date().toISOString().slice(0, 10));
  const notaTransporte = buildContractNotaTransporte(quote);

  return `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${conPresupuesto && conContrato ? "Presupuesto y Contrato" : conContrato ? "Contrato" : "Presupuesto"} — ${escapeHTML(clientName)} — HomyNest</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700&family=Poppins:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Open Sans',-apple-system,sans-serif;background:#F5F1E8;padding:24px 16px;color:#1A1A1A;line-height:1.4;min-height:100vh}
.hero{position:relative;max-width:820px;margin:0 auto 32px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.1)}
.hero-main{position:relative;width:100%;height:420px;overflow:hidden}
.hero-main img{width:100%;height:100%;object-fit:cover;display:block}
.hero-overlay{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.15) 0%,rgba(0,0,0,.55) 100%)}
.hero-content{position:absolute;bottom:0;left:0;right:0;padding:40px 44px;color:#fff;z-index:2}
.hero-logo{display:flex;align-items:center;gap:12px;margin-bottom:16px}
.hero-logo svg{flex-shrink:0}
.hero-logo span{font-size:24px;font-weight:800;letter-spacing:-.02em;text-shadow:0 2px 12px rgba(0,0,0,.4)}
.hero-title{font-family:'Poppins',sans-serif;font-size:42px;font-weight:900;letter-spacing:-.03em;line-height:1.1;margin-bottom:8px;text-shadow:0 2px 20px rgba(0,0,0,.3)}
.hero-sub{font-size:16px;font-weight:300;opacity:.85;line-height:1.5;max-width:500px}
.hero-strip{display:flex;gap:4px;height:140px}
.hero-strip img{flex:1;object-fit:cover;display:block;min-width:0}
.container{max-width:820px;margin:0 auto;background:#fff;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.1)}
.green-header{background:#2A4A47;color:#fff;padding:36px 44px 30px}
.brand-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px}
.brand{display:flex;align-items:center;gap:14px;font-size:28px;font-weight:800;letter-spacing:-.02em}
.web{font-size:22px;font-weight:700}
.header-divider{height:1px;background:rgba(255,255,255,.2);margin:0 0 22px}
.header-cols{display:flex;justify-content:space-between;gap:20px;align-items:flex-start}
.header-text{flex:1 1 auto;font-size:13px;line-height:1.6}
.header-meta{flex-shrink:0;text-align:right;font-size:13px;line-height:1.8}
.body{padding:48px 44px}
.project-row{margin-bottom:14px}
.project-label{font-size:12px;letter-spacing:.1em;color:#1A1A1A;font-weight:800}
.project-name{font-size:21px;font-weight:900;color:#1A1A1A;letter-spacing:-.01em}
.project-details{font-size:14px;color:#444;line-height:1.9}
.table-sep{height:1px;background:#1A1A1A;margin:20px 0 24px}
.budget-table{margin-bottom:0}
.budget-table table{width:100%;border-collapse:collapse}
.budget-table th{padding:10px 8px;font-size:11px;letter-spacing:.1em;color:#1A1A1A;font-weight:800;text-transform:uppercase;border-bottom:2px solid #1A1A1A}
.th-desc{text-align:left}.th-qty{text-align:center;width:100px}.th-price{text-align:right;width:140px}
.budget-table td{padding:16px 8px}
.td-desc{line-height:1.6;color:#1A1A1A;font-size:14px}
.td-qty{text-align:center;color:#1A1A1A;font-size:14px}
.td-price{text-align:right;font-weight:400;color:#1A1A1A;font-size:14px;white-space:nowrap}
.price-section{text-align:center;margin:40px 0 40px;padding:0}
.price-line{height:3px;background:linear-gradient(90deg,#2A4A47 0%,#5AC57E 50%,#2A4A47 100%);margin-bottom:36px}
.price-text{font-size:28px;font-weight:900;color:#1A1A1A;letter-spacing:.02em;white-space:nowrap}
.price-text .neto{font-size:15px;font-weight:700;margin-left:4px;vertical-align:baseline}
.terms-sep{height:1px;background:#ccc;margin:0 0 24px}
.terms{margin-bottom:28px}
.terms-title{font-size:14px;font-weight:800;color:#1A1A1A;letter-spacing:.04em;margin-bottom:16px;text-decoration:underline}
.terms ul{padding-left:22px;list-style-type:disc}
.terms li{font-size:13px;line-height:1.7;margin-bottom:6px}
.section-title{font-size:11px;letter-spacing:.14em;color:#2A4A47;font-weight:800;text-transform:uppercase;margin-bottom:12px}
.extras-box{border:1.5px dashed #FBBF24;border-radius:12px;padding:18px 20px;background:#F5F1E8;margin-bottom:32px}
.extras-row{display:flex;justify-content:space-between;align-items:baseline;padding:7px 0;border-bottom:1px dashed #E5E5E5;font-size:13px}
.extras-price{font-weight:600;white-space:nowrap}
.extras-total{border-top:1px solid #E5E5E5;margin-top:12px;padding-top:10px;display:flex;justify-content:space-between;font-weight:700;font-size:14px}
.logistics-box{border:1.5px dashed #2A4A47;border-radius:12px;padding:18px 20px;background:#F5F1E8;margin-bottom:32px}
.log-row{display:flex;justify-content:space-between;font-size:13px;padding:5px 0}
.log-row.total{font-weight:700;font-size:14px}
.log-divider{height:1px;background:#E5E5E5;margin:8px 0}
.note{font-size:11px;color:#666;margin-top:12px;font-style:italic}
.notes-box{background:#F5F1E8;border-left:4px solid #2A4A47;padding:16px 18px;border-radius:8px;margin-bottom:28px;font-size:13px;line-height:1.6}
.contract-section{max-width:820px;margin:40px auto 0;background:#fff;padding:48px 52px;box-shadow:0 4px 24px rgba(0,0,0,.1)}
.contract-section h2{font-family:'Poppins',sans-serif;font-size:22px;font-weight:800;text-align:center;margin:0 0 4px;letter-spacing:.02em}
.contract-section .subtitle{font-family:'Poppins',sans-serif;font-size:15px;font-weight:700;text-align:center;margin-bottom:6px;color:#A67C52}
.contract-section .yline{font-family:'Poppins',sans-serif;font-size:15px;font-weight:700;text-align:center;margin-bottom:4px}
.contract-section .client-line{font-family:'Poppins',sans-serif;font-size:15px;font-weight:700;text-align:center;margin-bottom:24px}
.clause{margin-bottom:18px}
.clause-title{font-weight:700;margin-bottom:4px}
.clause ol,.clause ul{padding-left:22px;margin-top:6px}
.clause li{margin-bottom:6px}
.bank-info{background:#F5F1E8;border-radius:8px;padding:14px 18px;margin:10px 0;font-size:13px;line-height:1.8}
.signatures{display:flex;justify-content:space-between;margin-top:48px;gap:40px}
.sig-block{flex:1;text-align:center;padding-top:16px;border-top:1px solid #1A1A1A}
.sig-block .name{font-weight:700;margin-top:8px}
.sig-block .role{font-size:12px;color:#666}
.contract-notes{margin-top:32px;border-top:1px solid #ccc;padding-top:16px}
.contract-notes .cn-title{font-weight:700;font-size:13px;margin-bottom:8px}
.contract-notes ul{padding-left:18px;list-style:none}
.contract-notes li{font-size:12px;line-height:1.7;margin-bottom:3px}
.contract-notes li::before{content:"_";margin-right:4px}
.green-bar{height:6px;background:linear-gradient(90deg,#2A4A47,#5AC57E,#2A4A47);margin-top:40px}
.reveal{opacity:0;transform:translateY(20px);transition:opacity .6s ease,transform .6s ease}
.reveal.in{opacity:1;transform:translateY(0)}
.hero,.green-header{-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media print{body{background:#fff;padding:0}.container,.hero,.contract-section{box-shadow:none}.reveal{opacity:1!important;transform:none!important}}
@media(max-width:640px){body{padding:0}.body{padding:32px 20px}.green-header{padding:26px 20px 22px}.price-text{font-size:22px}.project-name{font-size:18px}.signatures{flex-direction:column;gap:24px}.hero-main{height:260px}.hero-title{font-size:28px}.hero-content{padding:24px 20px}.contract-section{padding:32px 20px}}
</style></head>
<body>
${conPresupuesto ? `
<!-- HERO -->
<div class="hero">
  <div class="hero-main">
    <img src="${posters[0]}" alt="HomyNest Módulo">
    <div class="hero-overlay"></div>
    <div class="hero-content">
      <div class="hero-logo">
        <svg width="44" height="44" viewBox="0 0 1024 816" fill="#fff" xmlns="http://www.w3.org/2000/svg"><path d="M237.639,690C237.633,668.003,237.537,646.505,237.707,625.01C237.737,621.146,236.469,619.396,232.755,618.428C202.483,610.537,175.248,596.397,151.247,576.543C123.323,553.444,102.507,524.746,88.651,491.245C83.57,478.959,80.421,466.008,77.803,452.907C74.688,437.326,73.998,421.659,73.927,405.865C73.906,401.068,75.492,399.622,80.29,399.638C130.449,399.807,180.609,399.769,230.768,399.774C237.608,399.774,237.627,399.738,237.627,392.939C237.625,292.453,237.614,191.967,237.631,91.481C237.632,89.02,237.217,86.502,238.276,83.693C245.198,83.816,251.895,85.786,258.654,87.024C296.424,93.941,334.166,101.016,371.896,108.149C417.965,116.859,464.001,125.736,510.072,134.433C552.714,142.483,595.383,150.383,638.038,158.364C688.541,167.812,739.041,177.282,789.546,186.728C797.117,188.144,797.143,188.106,797.144,196.066C797.145,261.557,797.136,327.048,797.136,392.538C797.137,399.744,797.156,399.756,804.2,399.756C853.859,399.756,903.519,399.748,953.179,399.748C960.219,399.747,960.058,399.766,960.286,406.936C961.195,435.618,955.904,463.267,945.48,489.82C933.318,520.798,914.543,547.331,890.057,570.01C868.798,589.701,843.931,603.055,817.317,613.597C812.391,615.548,807.166,616.819,801.994,618.047C798.235,618.938,797.051,620.882,797.066,624.705C797.2,657.7,797.144,690.696,797.148,723.691C797.149,731.345,797.155,731.346,789.432,731.349C783.766,731.351,778.1,731.36,772.434,731.345C765.917,731.328,765.875,731.284,765.874,724.533C765.87,692.204,765.874,659.875,765.869,627.546C765.868,620.266,765.856,620.25,758.383,620.25C597.239,620.244,436.095,620.241,274.951,620.241C268.345,620.241,268.318,620.258,268.314,626.792C268.299,659.288,268.304,691.783,268.29,724.279C268.287,731.33,268.265,731.336,261.047,731.345C254.882,731.352,248.711,731.203,242.552,731.395C238.907,731.508,237.532,730.187,237.58,726.485C237.734,714.492,237.639,702.495,237.639,690ZM747.499,399.764C751.832,399.761,756.179,399.543,760.494,399.816C764.646,400.079,765.941,398.5,765.934,394.376C765.83,335.877,765.825,277.377,765.945,218.878C765.953,214.854,764.369,213.243,760.717,212.565C731.783,207.192,702.862,201.746,673.937,196.329C638.306,189.655,602.668,183.016,567.044,176.307C533.548,169.998,500.069,163.597,466.575,157.275C430.146,150.398,393.707,143.577,357.276,136.709C330.313,131.626,303.38,126.372,276.382,121.483C268.449,120.047,268.303,118.105,268.304,128.281C268.31,216.447,268.31,304.613,268.313,392.779C268.314,399.777,268.319,399.781,275.503,399.781C432.502,399.775,589.501,399.769,747.499,399.764ZM765.883,560.5C765.891,519.502,765.906,478.504,765.899,437.506C765.898,431.212,765.609,430.928,759.511,430.928C598.018,430.917,436.525,430.913,275.032,430.915C268.323,430.915,268.292,430.953,268.292,437.531C268.292,486.362,268.3,535.193,268.338,584.025C268.339,585.621,267.809,587.371,269.422,589.118C270.622,589.118,272.104,589.117,273.585,589.118C349.572,589.121,425.559,589.127,501.546,589.128C571.043,589.128,640.54,589.127,710.037,589.118C726.203,589.116,742.368,589.086,758.534,589.057C765.847,589.045,765.857,589.032,765.874,581.499C765.89,574.833,765.88,568.166,765.883,560.5ZM237.633,522.5C237.634,495.844,237.638,469.187,237.634,442.531C237.632,430.895,237.625,430.915,226.298,430.916C188.479,430.921,150.66,430.897,112.841,430.934C110.603,430.937,108.179,430.281,105.833,432.208C110.402,472.588,126.282,508.199,154.085,537.744C176.736,561.814,204.513,578.522,237.632,588.308C237.632,565.982,237.632,544.741,237.633,522.5ZM797.13,566.5C797.13,573.394,797.13,580.288,797.13,586.567C799.205,587.702,800.154,587.263,801.087,586.958C835.099,575.825,864.238,557.029,887.206,529.642C909.486,503.074,922.941,472.193,927.803,437.721C928.76,430.943,928.791,430.929,921.739,430.927C882.605,430.919,843.472,430.919,804.339,430.921C797.133,430.921,797.102,430.932,797.102,438.109C797.103,480.572,797.119,523.036,797.13,566.5Z"/></svg>
        <span>HomyNest</span>
      </div>
      <div class="hero-title">${escapeHTML(info.title)}</div>
      <div class="hero-sub">Diseñada para adaptarse a tu terreno y estilo de vida.</div>
    </div>
  </div>
  <div class="hero-strip">
    <img src="${posters[1]}" alt="Construcción">
    <img src="${posters[2]}" alt="Terraza">
  </div>
</div>

<!-- PRESUPUESTO -->
<div class="container">
  <div class="green-header">
    <div class="brand-row">
      <div class="brand">
        <svg width="48" height="48" viewBox="0 0 1024 816" fill="#fff" xmlns="http://www.w3.org/2000/svg"><path d="M237.639,690C237.633,668.003,237.537,646.505,237.707,625.01C237.737,621.146,236.469,619.396,232.755,618.428C202.483,610.537,175.248,596.397,151.247,576.543C123.323,553.444,102.507,524.746,88.651,491.245C83.57,478.959,80.421,466.008,77.803,452.907C74.688,437.326,73.998,421.659,73.927,405.865C73.906,401.068,75.492,399.622,80.29,399.638C130.449,399.807,180.609,399.769,230.768,399.774C237.608,399.774,237.627,399.738,237.627,392.939C237.625,292.453,237.614,191.967,237.631,91.481C237.632,89.02,237.217,86.502,238.276,83.693C245.198,83.816,251.895,85.786,258.654,87.024C296.424,93.941,334.166,101.016,371.896,108.149C417.965,116.859,464.001,125.736,510.072,134.433C552.714,142.483,595.383,150.383,638.038,158.364C688.541,167.812,739.041,177.282,789.546,186.728C797.117,188.144,797.143,188.106,797.144,196.066C797.145,261.557,797.136,327.048,797.136,392.538C797.137,399.744,797.156,399.756,804.2,399.756C853.859,399.756,903.519,399.748,953.179,399.748C960.219,399.747,960.058,399.766,960.286,406.936C961.195,435.618,955.904,463.267,945.48,489.82C933.318,520.798,914.543,547.331,890.057,570.01C868.798,589.701,843.931,603.055,817.317,613.597C812.391,615.548,807.166,616.819,801.994,618.047C798.235,618.938,797.051,620.882,797.066,624.705C797.2,657.7,797.144,690.696,797.148,723.691C797.149,731.345,797.155,731.346,789.432,731.349C783.766,731.351,778.1,731.36,772.434,731.345C765.917,731.328,765.875,731.284,765.874,724.533C765.87,692.204,765.874,659.875,765.869,627.546C765.868,620.266,765.856,620.25,758.383,620.25C597.239,620.244,436.095,620.241,274.951,620.241C268.345,620.241,268.318,620.258,268.314,626.792C268.299,659.288,268.304,691.783,268.29,724.279C268.287,731.33,268.265,731.336,261.047,731.345C254.882,731.352,248.711,731.203,242.552,731.395C238.907,731.508,237.532,730.187,237.58,726.485C237.734,714.492,237.639,702.495,237.639,690ZM747.499,399.764C751.832,399.761,756.179,399.543,760.494,399.816C764.646,400.079,765.941,398.5,765.934,394.376C765.83,335.877,765.825,277.377,765.945,218.878C765.953,214.854,764.369,213.243,760.717,212.565C731.783,207.192,702.862,201.746,673.937,196.329C638.306,189.655,602.668,183.016,567.044,176.307C533.548,169.998,500.069,163.597,466.575,157.275C430.146,150.398,393.707,143.577,357.276,136.709C330.313,131.626,303.38,126.372,276.382,121.483C268.449,120.047,268.303,118.105,268.304,128.281C268.31,216.447,268.31,304.613,268.313,392.779C268.314,399.777,268.319,399.781,275.503,399.781C432.502,399.775,589.501,399.769,747.499,399.764ZM765.883,560.5C765.891,519.502,765.906,478.504,765.899,437.506C765.898,431.212,765.609,430.928,759.511,430.928C598.018,430.917,436.525,430.913,275.032,430.915C268.323,430.915,268.292,430.953,268.292,437.531C268.292,486.362,268.3,535.193,268.338,584.025C268.339,585.621,267.809,587.371,269.422,589.118C270.622,589.118,272.104,589.117,273.585,589.118C349.572,589.121,425.559,589.127,501.546,589.128C571.043,589.128,640.54,589.127,710.037,589.118C726.203,589.116,742.368,589.086,758.534,589.057C765.847,589.045,765.857,589.032,765.874,581.499C765.89,574.833,765.88,568.166,765.883,560.5ZM237.633,522.5C237.634,495.844,237.638,469.187,237.634,442.531C237.632,430.895,237.625,430.915,226.298,430.916C188.479,430.921,150.66,430.897,112.841,430.934C110.603,430.937,108.179,430.281,105.833,432.208C110.402,472.588,126.282,508.199,154.085,537.744C176.736,561.814,204.513,578.522,237.632,588.308C237.632,565.982,237.632,544.741,237.633,522.5ZM797.13,566.5C797.13,573.394,797.13,580.288,797.13,586.567C799.205,587.702,800.154,587.263,801.087,586.958C835.099,575.825,864.238,557.029,887.206,529.642C909.486,503.074,922.941,472.193,927.803,437.721C928.76,430.943,928.791,430.929,921.739,430.927C882.605,430.919,843.472,430.919,804.339,430.921C797.133,430.921,797.102,430.932,797.102,438.109C797.103,480.572,797.119,523.036,797.13,566.5Z"/></svg>
        <span>HomyNest</span>
      </div>
      <div class="web">www.homynest.cl</div>
    </div>
    <div class="header-divider"></div>
    <div class="header-cols">
      <div class="header-text">
        ${cabeceraHTML(quote, ufVal)}
      </div>
      <div class="header-meta">
        <div><strong>Fecha:</strong> ${escapeHTML(fmtDate(quote.createdAt))}</div>
        <div><strong>Validez:</strong> ${escapeHTML(quote.validez || DEFAULT_VALIDEZ)}</div>
      </div>
    </div>
  </div>
  <div class="body">
    <div class="project reveal">
      <div class="project-row">
        <span class="project-label">PROYECTO:</span>
        <span class="project-name">${escapeHTML(tx.titulo)}</span>
      </div>
      <div class="project-details">
        <div><strong>Cliente:</strong> ${escapeHTML(clientName)}</div>
        ${tx.ubicacion ? `<div><strong>Ubicación:</strong> ${escapeHTML(tx.ubicacion)}</div>` : ""}
        <div><strong>Construcción:</strong> ${escapeHTML(tx.construccion)}</div>
        ${arquitectoHTML(tx)}
      </div>
    </div>
    <div class="table-sep"></div>
    <div class="budget-table reveal">
      <table><thead><tr><th class="th-desc">DESCRIPCIÓN</th><th class="th-qty">CANTIDAD</th><th class="th-price">PRECIO NETO</th></tr></thead>
      <tbody>${filasTablaHTML(quote, tx, CLASES_TD)}</tbody></table>
    </div>
    <div class="price-section reveal">
      <div class="price-line"></div>
      <div class="price-text">PRECIO OFERTA :&nbsp;&nbsp; ${fmt(t.precio)} <span class="neto">NETO</span></div>
    </div>
    <div class="terms-sep"></div>
    <div class="terms reveal">
      <div class="terms-title">TÉRMINOS Y CONDICIONES</div>
      <ul>${termsHTML}</ul>
    </div>
    ${extrasHTML}
    ${logHTML}
    ${notesHTML}
  </div>
</div>
` : ""}
${conContrato ? `
<!-- CONTRATO -->
<div class="contract-section"${conPresupuesto ? "" : ' style="margin-top:0"'}>
  <h2>CONTRATO MÓDULOS</h2>
  <div class="subtitle">HOMYNEST&reg;</div>
  <div class="yline">y</div>
  <div class="client-line">${escapeHTML(clientName).toUpperCase()}</div>

  <p style="text-align:justify;margin-bottom:18px;font-size:14px;line-height:1.7">
    En ${escapeHTML(cCiudad)}, a ${escapeHTML(cFecha)}, entre <strong>${escapeHTML(clientName)}</strong>,
    cédula de identidad N° <strong>${escapeHTML(cRut)}</strong>,
    domiciliado/a para estos efectos en <strong>${escapeHTML(cDir)}</strong>,
    en adelante denominado/a indistintamente como "MANDANTE", y HOMYNEST Servicios Ltda,
    rut 78.294.321-9, representada por don Cristóbal Letelier García, cédula de identidad N° 15.320.659-7, arquitecto,
    domiciliado para estos efectos en camino pasarela Quelhue kilómetro 2, Comuna de Pucón,
    Región de la Araucanía, en adelante denominado indistintamente como "<strong>HOMYNEST</strong>",
    han convenido la compra del producto denominado "<strong>MÓDULO HOMYNEST</strong>",
    de acuerdo a los siguientes términos y condiciones:
  </p>

  <div class="clause">
    <p class="clause-title">Primero: OBJETO</p>
    <p style="text-align:justify;font-size:14px">${escapeHTML(clientName)} contrata los servicios de HOMYNEST, para comprar vivienda modular de <strong>${quote.mt2} m²</strong>, según planos y especificaciones técnicas aprobadas por el cliente.</p>
  </div>

  <div class="clause">
    <p class="clause-title">Segundo: PRECIO</p>
    <p style="font-size:14px">El precio a pagar por módulos HOMYNEST, corresponde a la suma única y total de</p>
    <p style="text-align:center;font-size:20px;font-weight:800;margin:12px 0;color:#2A4A47;font-family:'Poppins',sans-serif">${fmt(precio)} neto</p>
  </div>

  <div class="clause">
    <p class="clause-title">Tercero: FORMA DE PAGO</p>
    <ol style="font-size:14px;line-height:1.7">
      <li>Reserva diseño y planificación: El pago de la reserva de diseño y planificación será de <strong>$300.000</strong></li>
      <li>Reserva de cupo para fabricación: El pago de la reserva de cupo para fabricación será de <strong>$1.700.000</strong></li>
      <li>Inicio fabricación: El pago del anticipo será de un <strong>50% del monto total</strong>, incluyendo ambos pagos anteriores de reserva.</li>
      <li>Estado de avance 1: será de un <strong>25% una vez instaladas las ventanas</strong>.</li>
      <li>Entrega de los módulos: El pago será de un <strong>25% saliendo los módulos del taller</strong>.</li>
      <li>Garantía de entrega: Se establece una fecha de 15 días para revisión de detalles finales de los módulos por parte del mandante. HOMYNEST se hará cargo de las postventas revisadas y se fijará una revisión final para la obtención del VB° del mandante.</li>
      <li>Transferencias: El pago de esta compra se realizarán mediante transferencias electrónicas, a la siguiente cuenta bancaria:</li>
    </ol>
    <div class="bank-info">
      <strong>Titular:</strong> HOMYNEST SERVICIOS ARQUITECTURA LIMITADA<br>
      <strong>N° de cuenta Vista:</strong> 12533822<br>
      <strong>RUT:</strong> 78.294.321-9<br>
      <strong>Banco:</strong> Global66<br>
      <strong>Mail comprobante:</strong> VENTAS+PAGOS@HOMYNEST.CL
    </div>
    <p style="font-size:13px;margin-top:8px;text-align:justify">Cualquier modificación de diseño del módulo, se deberán anotar y aceptar vía e-mail. Si esta modificación o instrucción genera mayores gastos, éstos deberán ser visados, aceptados y pagados por el Mandante previo a su ejecución.</p>
  </div>

  <div class="clause">
    <p class="clause-title">Quinto: ENTREGA</p>
    <p style="text-align:justify;font-size:14px">El módulo debe ser entregado listo para su instalación en 35 días hábiles, contado desde la aprobación del diseño final del módulo revisada con el arquitecto a cargo del producto y el pago final del 100% del anticipo, o a definir entre las partes.</p>
  </div>

  <div class="clause">
    <p class="clause-title">Sexto: LIMITACIÓN DE RESPONSABILIDAD</p>
    <p style="text-align:justify;font-size:14px">HOMYNEST no se hace responsable por adicionales, tales como, permisos en la propiedad, dificultades del lugar de emplazamiento, como despejes y podas, nivelaciones de terreno, ejecución de caminos, empalmes, etc.</p>
  </div>

  <div class="clause">
    <p class="clause-title">Séptimo: TÉRMINO ANTICIPADO</p>
    <p style="font-size:14px">Se puede dar término al contrato de manera inmediata, en los siguientes casos.</p>
    <ol style="font-size:14px;line-height:1.7">
      <li>Incumplimiento del contrato por cualquiera de las partes.</li>
      <li>Entrega de los productos en mal estado y/o defectuosos.</li>
      <li>Incumplimiento de pago del mandante.</li>
    </ol>
  </div>

  <div class="clause">
    <p class="clause-title">Octavo: OBLIGACIONES</p>
    <p style="font-size:14px">Serán obligaciones de HOMYNEST las siguientes:</p>
    <ul style="font-size:14px;line-height:1.7;padding-left:22px;list-style:disc">
      <li style="margin-bottom:8px;text-align:justify">Cumplir lo estipulado en el presente contrato, específicamente con las especificaciones técnicas, planos y presupuesto ofertado y aceptado por cliente.</li>
      <li style="text-align:justify">Respetar la GARANTÍA HOMYNEST, válida por 1 año contando desde la recepción conforme del módulo. Se hace presente que la GARANTÍA HOMYNEST contempla las reparaciones necesarias que pudieren suscitarse producto de defectos de construcción o fallas de material objeto del presente contrato, no así por su uso o elementos externos.</li>
    </ul>
  </div>

  <div class="clause">
    <p class="clause-title">Noveno: DOMICILIO Y JURISDICCIÓN</p>
    <p style="text-align:justify;font-size:14px">Para todos los efectos legales del presente contrato, ambas partes fijan su domicilio en la Comuna de Pucón, sometiendo la jurisdicción a sus tribunales de justicia.</p>
  </div>

  <div class="clause">
    <p class="clause-title">Diez: EJEMPLARES</p>
    <p style="font-size:14px">El presente contrato se firma digitalmente, en 2 ejemplares, de idéntico tenor.</p>
  </div>

  <div class="signatures">
    <div class="sig-block">
      <div class="name">${escapeHTML(clientName)}</div>
      <div class="role">RUT: ${escapeHTML(cRut)}</div>
    </div>
    <div class="sig-block">
      <div class="name">Cristóbal Letelier García</div>
      <div class="role">RUT: 15.320.659-7<br>P.p. HOMYNEST Servicios Ltda.<br>78.294.321-9</div>
    </div>
  </div>

  <div class="contract-notes">
    <div class="cn-title">Notas:</div>
    <ul>
      <li>${escapeHTML(notaTransporte)}</li>
      <li>El módulo incluye 15 puntos de apoyo básicos por módulo, nivelados en terreno (a excepción de terrenos complejos).</li>
      <li>Incluye modificaciones de diseño con Arquitecto.</li>
      <li>Se dejan en un extremo de los módulos puntos de red directos para empalme de luz, agua y fosa.</li>
      <li>No incluye provisión e instalación de fosa. (servicio aparte)</li>
      <li>No considera proyectos de especialidades (TE1 (luz), TC6 (gas), Factibilidad de Agua y Alcantarillado).</li>
      <li>No considera empalme eléctrico.</li>
      <li>No considera empalme a red de agua.</li>
      <li>No considera caminos ni obras exteriores en terreno.</li>
      <li>No considera instalación de red de gas.</li>
    </ul>
  </div>

  ${(() => {
    const hasExtras = (extrasActive.length > 0) || (quote.customExtras && quote.customExtras.length > 0);
    const hasNotas = cd.notas;
    if (!hasExtras && !hasNotas) return "";
    const customExtrasTotal = (quote.customExtras || []).reduce((s, ce) => s + (ce.value || 0), 0);
    const allExtrasTotal = extrasTotal + customExtrasTotal;
    let html = '<div style="margin-top:32px;border-top:2px solid #1A1A1A;padding-top:20px">';
    html += '<p style="font-weight:800;font-size:15px;margin-bottom:14px;text-transform:uppercase;letter-spacing:.05em">Anexos</p>';
    if (hasExtras) {
      html += '<p style="font-weight:700;font-size:13px;margin-bottom:10px">Adicionales al presupuesto:</p>';
      html += '<table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="border-bottom:1.5px solid #1A1A1A"><th style="text-align:left;padding:6px 0;font-weight:700">Ítem</th><th style="text-align:center;padding:6px 8px;font-weight:700">Detalle</th><th style="text-align:right;padding:6px 0;font-weight:700">Valor</th></tr></thead><tbody>';
      extrasActive.forEach(([id, v]) => {
        const def = EXTRAS.find((e) => e.id === id);
        if (def) html += `<tr style="border-bottom:1px solid #E5E5E5"><td style="padding:8px 0">${escapeHTML(def.label)}</td><td style="padding:8px 8px;text-align:center">${v.qty} ${escapeHTML(def.unit)}</td><td style="padding:8px 0;text-align:right;font-weight:600">${fmt(v.qty * v.price)} + IVA</td></tr>`;
      });
      (quote.customExtras || []).forEach((ce) => {
        html += `<tr style="border-bottom:1px solid #E5E5E5"><td style="padding:8px 0">${escapeHTML(ce.name)}</td><td style="padding:8px 8px;text-align:center">—</td><td style="padding:8px 0;text-align:right;font-weight:600">${fmt(ce.value)} + IVA</td></tr>`;
      });
      html += `</tbody><tfoot><tr style="border-top:1.5px solid #1A1A1A"><td colspan="2" style="padding:10px 0;font-weight:800">Total adicionales</td><td style="padding:10px 0;text-align:right;font-weight:800">${fmt(allExtrasTotal)} + IVA</td></tr></tfoot></table>`;
      html += '<p style="font-size:11px;color:#666;margin-top:8px;font-style:italic">* Estos ítems se cotizan por separado del presupuesto principal del contrato.</p>';
    }
    if (hasNotas) {
      html += `<div style="margin-top:14px"><p style="font-weight:700;font-size:13px;margin-bottom:6px">Nota:</p><p style="font-size:13px;line-height:1.7;white-space:pre-wrap;text-align:justify">${escapeHTML(cd.notas)}</p></div>`;
    }
    html += '</div>';
    return html;
  })()}

  <div class="green-bar"></div>
</div>
` : ""}

<script>
const io=new IntersectionObserver(e=>{e.forEach(el=>{if(el.isIntersecting){el.target.classList.add('in');io.unobserve(el.target)}})},{threshold:.15});
document.querySelectorAll('.reveal').forEach(el=>io.observe(el));
setTimeout(()=>{document.querySelectorAll('.reveal').forEach(el=>el.classList.add('in'))},800);
</script>
</body></html>`;
}

function buildEmailHTML(quote, contractData, liveUf, quoteUrl) {
  const t = quote.totals;
  const info = projectInfo(quote, liveUf);
  const tx = textosPresupuesto(quote, info);
  const ufVal = liveUf || C.uf;
  const clientName = quote.client.name || "";
  const precio = t.precio;
  const clientLoc = quote.comuna ? `${escapeHTML(quote.comuna.nombre)}, ${escapeHTML(quote.comuna.region)}` : "";
  const zonaInc = quote.comuna ? esZonaIncluida(quote.comuna) : false;
  const descLabel = info.isCasa ? "Casa" : "Módulo";
  const termsHTML = (quote.terms || DEFAULT_TERMS).map(term => `<li style="font-size:13px;line-height:1.7;margin-bottom:6px">${escapeHTML(term)}</li>`).join("");
  const posters = getModelPosters(quote);
  const F = "font-family:'Helvetica Neue',Arial,sans-serif;";

  const extrasActive = quote.extras ? Object.entries(quote.extras) : [];
  const extrasTotal = extrasActive.reduce((s, [, v]) => s + v.qty * v.price, 0);
  const customActive = (quote.customExtras || []).filter((ce) => ce.name);
  const adicTotal = extrasTotal + customActive.reduce((s, ce) => s + (ce.value || 0), 0);
  const extrasHTML = extrasActive.length + customActive.length > 0
    ? `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:2px dashed #FBBF24;border-radius:12px;background:#F5F1E8;margin-bottom:32px;">
        <tr><td style="padding:18px 20px;">
          <div style="${F}font-size:11px;letter-spacing:0.14em;color:#2A4A47;font-weight:800;text-transform:uppercase;margin-bottom:12px">ADICIONALES PROYECTO (COTIZACIÓN APARTE)</div>
          ${extrasActive.map(([id, v]) => {
            const def = EXTRAS.find(e => e.id === id);
            return def ? `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-bottom:1px dashed #E5E5E5"><tr><td style="${F}font-size:13px;padding:7px 0">${escapeHTML(def.label)} — ${v.qty} ${escapeHTML(def.unit)}</td><td style="${F}font-size:13px;padding:7px 0;text-align:right;font-weight:600;white-space:nowrap">${fmt(v.qty * v.price)} + IVA</td></tr></table>` : "";
          }).join("")}
          ${customActive.map((ce) => `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-bottom:1px dashed #E5E5E5"><tr><td style="${F}font-size:13px;padding:7px 0">${escapeHTML(ce.name)}</td><td style="${F}font-size:13px;padding:7px 0;text-align:right;font-weight:600;white-space:nowrap">${fmt(ce.value || 0)} + IVA</td></tr></table>`).join("")}
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #E5E5E5;margin-top:12px"><tr><td style="${F}font-weight:700;font-size:14px;padding-top:10px">Total adicionales proyecto</td><td style="${F}font-weight:700;font-size:14px;padding-top:10px;text-align:right">${fmt(adicTotal)} + IVA</td></tr></table>
          <div style="${F}font-size:11px;color:#666;margin-top:12px;font-style:italic">* Estos ítems se cotizan por separado del presupuesto principal.</div>
        </td></tr>
      </table>` : "";

  const logHTML = quote.comuna && !esAdicionales(quote)
    ? zonaInc
      ? `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:2px dashed #2A4A47;border-radius:12px;background:#F5F1E8;margin-bottom:32px">
          <tr><td style="padding:18px 20px">
            <div style="${F}font-size:11px;letter-spacing:0.14em;color:#2A4A47;font-weight:800;text-transform:uppercase;margin-bottom:12px">LOGÍSTICA — ${escapeHTML(quote.comuna.nombre)}, ${escapeHTML(quote.comuna.region)}</div>
            <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="${F}font-size:13px;padding:5px 0">Distancia</td><td style="${F}font-size:13px;padding:5px 0;text-align:right">${fmtNum(quote.comuna.km)} km</td></tr></table>
            <div style="height:1px;background:#E5E5E5;margin:8px 0"></div>
            <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="${F}font-weight:700;font-size:14px;padding:5px 0">Transporte e izaje</td><td style="${F}font-weight:700;font-size:14px;padding:5px 0;text-align:right;color:#16A34A">Incluido</td></tr></table>
            <div style="${F}font-size:11px;color:#666;margin-top:12px;font-style:italic">* Envío e instalación incluida para las regiones de la Araucanía y Los Ríos.</div>
          </td></tr>
        </table>`
      : `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:2px dashed #2A4A47;border-radius:12px;background:#F5F1E8;margin-bottom:32px">
          <tr><td style="padding:18px 20px">
            <div style="${F}font-size:11px;letter-spacing:0.14em;color:#2A4A47;font-weight:800;text-transform:uppercase;margin-bottom:12px">LOGÍSTICA — ${escapeHTML(quote.comuna.nombre)}, ${escapeHTML(quote.comuna.region)}</div>
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr><td style="${F}font-size:13px;padding:5px 0">Distancia</td><td style="${F}font-size:13px;padding:5px 0;text-align:right">${fmtNum(quote.comuna.km)} km</td></tr>
              <tr><td style="${F}font-size:13px;padding:5px 0">Transporte</td><td style="${F}font-size:13px;padding:5px 0;text-align:right">${fmt(quote.comuna.transporte)}</td></tr>
              <tr><td style="${F}font-size:13px;padding:5px 0">Izaje</td><td style="${F}font-size:13px;padding:5px 0;text-align:right">${fmt(quote.comuna.izaje)}</td></tr>
            </table>
            <div style="height:1px;background:#E5E5E5;margin:8px 0"></div>
            <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="${F}font-weight:700;font-size:14px;padding:5px 0">Total logística</td><td style="${F}font-weight:700;font-size:14px;padding:5px 0;text-align:right">${fmt(t.totalLog)}</td></tr></table>
            <div style="${F}font-size:11px;color:#666;margin-top:12px;font-style:italic">* Valor de logística cotizado aparte, no incluido en el precio oferta.</div>
          </td></tr>
        </table>` : "";

  const notesHTML = quote.client.notes
    ? `<div style="background:#F5F1E8;border-left:4px solid #2A4A47;padding:16px 18px;border-radius:8px;margin-bottom:28px;${F}font-size:13px;line-height:1.6">${escapeHTML(quote.client.notes).replace(/\n/g, "<br>")}</div>` : "";

  const cd = contractData || {};
  const cRut = cd.rut || "xx.xxx.xxx-x";
  const cDir = cd.direccion || "________________________";
  const cCiudad = cd.ciudad || "Pucón";
  const cFecha = cd.fechaContrato ? formatFechaContrato(cd.fechaContrato) : formatFechaContrato(new Date().toISOString().slice(0, 10));
  const notaTransporte = buildContractNotaTransporte(quote);

  return `<div style="background:#F5F1E8;padding:24px 16px;${F}color:#1A1A1A;line-height:1.4">

<table align="center" width="820" cellpadding="0" cellspacing="0" border="0" style="max-width:100%;margin:0 auto;background:#fff">
  <tr><td style="background:#2A4A47;padding:36px 44px 30px">
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td style="${F}font-size:28px;font-weight:800;color:#fff;letter-spacing:-0.02em">HomyNest</td>
        <td style="${F}font-size:22px;font-weight:700;color:#fff;text-align:right">www.homynest.cl</td>
      </tr>
    </table>
    <div style="height:1px;background:#49635f;margin:24px 0 22px"></div>
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td style="${F}font-size:13px;line-height:1.6;color:#fff" valign="top">
          ${cabeceraHTML(quote, ufVal)}
        </td>
        <td style="${F}font-size:13px;line-height:1.8;color:#fff;text-align:right" valign="top">
          <div><strong>Fecha:</strong> ${escapeHTML(fmtDate(quote.createdAt))}</div>
          <div><strong>Validez:</strong> ${escapeHTML(quote.validez || DEFAULT_VALIDEZ)}</div>
        </td>
      </tr>
    </table>
  </td></tr>

  <tr><td style="padding:48px 44px">
    <div style="margin-bottom:14px">
      <div style="${F}font-size:12px;letter-spacing:0.1em;font-weight:800">PROYECTO:</div>
      <div style="${F}font-size:21px;font-weight:900;letter-spacing:-0.01em">${escapeHTML(tx.titulo)}</div>
    </div>
    <div style="${F}font-size:14px;color:#444;line-height:1.9">
      <div><strong>Cliente:</strong> ${escapeHTML(clientName)}</div>
      ${tx.ubicacion ? `<div><strong>Ubicación:</strong> ${escapeHTML(tx.ubicacion)}</div>` : ""}
      <div><strong>Construcción:</strong> ${escapeHTML(tx.construccion)}</div>
      ${arquitectoHTML(tx)}
    </div>

    <div style="height:1px;background:#1A1A1A;margin:20px 0 24px"></div>

    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:0">
      <thead><tr>
        <th style="${F}padding:10px 8px;font-size:11px;letter-spacing:0.1em;font-weight:800;text-transform:uppercase;border-bottom:2px solid #1A1A1A;text-align:left">DESCRIPCIÓN</th>
        <th style="${F}padding:10px 8px;font-size:11px;letter-spacing:0.1em;font-weight:800;text-transform:uppercase;border-bottom:2px solid #1A1A1A;text-align:center;width:100px">CANTIDAD</th>
        <th style="${F}padding:10px 8px;font-size:11px;letter-spacing:0.1em;font-weight:800;text-transform:uppercase;border-bottom:2px solid #1A1A1A;text-align:right;width:140px">PRECIO NETO</th>
      </tr></thead>
      <tbody>${filasTablaHTML(quote, tx, { desc: `style="${F}padding:16px 8px;line-height:1.6;font-size:14px"`, qty: `style="${F}padding:16px 8px;text-align:center;font-size:14px"`, price: `style="${F}padding:16px 8px;text-align:right;font-size:14px;white-space:nowrap"` })}</tbody>
    </table>

    <div style="text-align:center;margin:40px 0">
      <div style="height:3px;background:#2A4A47;margin-bottom:36px"></div>
      <div style="${F}font-size:28px;font-weight:900;letter-spacing:0.02em;white-space:nowrap">PRECIO OFERTA :&nbsp;&nbsp; ${fmt(t.precio)} <span style="font-size:15px;font-weight:700;margin-left:4px">NETO</span></div>
    </div>

    <div style="height:1px;background:#ccc;margin:0 0 24px"></div>
    <div style="margin-bottom:28px">
      <div style="${F}font-size:14px;font-weight:800;letter-spacing:0.04em;margin-bottom:16px;text-decoration:underline">TÉRMINOS Y CONDICIONES</div>
      <ul style="padding-left:22px;list-style-type:disc">${termsHTML}</ul>
    </div>

    ${extrasHTML}
    ${logHTML}
    ${notesHTML}
  </td></tr>
</table>

<table align="center" width="820" cellpadding="0" cellspacing="0" border="0" style="max-width:100%;margin:40px auto 0;background:#fff">
  <tr><td style="padding:48px 52px">
    <h2 style="${F}font-size:22px;font-weight:800;text-align:center;margin:0 0 4px;letter-spacing:0.02em">CONTRATO MÓDULOS</h2>
    <div style="${F}font-size:15px;font-weight:700;text-align:center;margin-bottom:6px;color:#A67C52">HOMYNEST&reg;</div>
    <div style="${F}font-size:15px;font-weight:700;text-align:center;margin-bottom:4px">y</div>
    <div style="${F}font-size:15px;font-weight:700;text-align:center;margin-bottom:24px">${escapeHTML(clientName).toUpperCase()}</div>

    <p style="text-align:justify;margin-bottom:18px;${F}font-size:14px;line-height:1.7">
      En ${escapeHTML(cCiudad)}, a ${escapeHTML(cFecha)}, entre <strong>${escapeHTML(clientName)}</strong>,
      cédula de identidad N° <strong>${escapeHTML(cRut)}</strong>,
      domiciliado/a para estos efectos en <strong>${escapeHTML(cDir)}</strong>,
      en adelante denominado/a indistintamente como &quot;MANDANTE&quot;, y HOMYNEST Servicios Ltda,
      rut 78.294.321-9, representada por don Cristóbal Letelier García, cédula de identidad N° 15.320.659-7, arquitecto,
      domiciliado para estos efectos en camino pasarela Quelhue kilómetro 2, Comuna de Pucón,
      Región de la Araucanía, en adelante denominado indistintamente como &quot;<strong>HOMYNEST</strong>&quot;,
      han convenido la compra del producto denominado &quot;<strong>MÓDULO HOMYNEST</strong>&quot;,
      de acuerdo a los siguientes términos y condiciones:
    </p>

    <div style="margin-bottom:18px">
      <p style="${F}font-weight:700;margin-bottom:4px">Primero: OBJETO</p>
      <p style="text-align:justify;${F}font-size:14px">${escapeHTML(clientName)} contrata los servicios de HOMYNEST, para comprar vivienda modular de <strong>${quote.mt2} m²</strong>, según planos y especificaciones técnicas aprobadas por el cliente.</p>
    </div>

    <div style="margin-bottom:18px">
      <p style="${F}font-weight:700;margin-bottom:4px">Segundo: PRECIO</p>
      <p style="${F}font-size:14px">El precio a pagar por módulos HOMYNEST, corresponde a la suma única y total de</p>
      <p style="text-align:center;font-size:20px;font-weight:800;margin:12px 0;color:#2A4A47;${F}">${fmt(precio)} neto</p>
    </div>

    <div style="margin-bottom:18px">
      <p style="${F}font-weight:700;margin-bottom:4px">Tercero: FORMA DE PAGO</p>
      <ol style="${F}font-size:14px;line-height:1.7;padding-left:22px">
        <li style="margin-bottom:6px">Reserva diseño y planificación: El pago de la reserva de diseño y planificación será de <strong>$300.000</strong></li>
        <li style="margin-bottom:6px">Reserva de cupo para fabricación: El pago de la reserva de cupo para fabricación será de <strong>$1.700.000</strong></li>
        <li style="margin-bottom:6px">Inicio fabricación: El pago del anticipo será de un <strong>50% del monto total</strong>, incluyendo ambos pagos anteriores de reserva.</li>
        <li style="margin-bottom:6px">Estado de avance 1: será de un <strong>25% una vez instaladas las ventanas</strong>.</li>
        <li style="margin-bottom:6px">Entrega de los módulos: El pago será de un <strong>25% saliendo los módulos del taller</strong>.</li>
        <li style="margin-bottom:6px">Garantía de entrega: Se establece una fecha de 15 días para revisión de detalles finales de los módulos por parte del mandante. HOMYNEST se hará cargo de las postventas revisadas y se fijará una revisión final para la obtención del VB° del mandante.</li>
        <li style="margin-bottom:6px">Transferencias: El pago de esta compra se realizarán mediante transferencias electrónicas, a la siguiente cuenta bancaria:</li>
      </ol>
      <div style="background:#F5F1E8;border-radius:8px;padding:14px 18px;margin:10px 0;${F}font-size:13px;line-height:1.8">
        <strong>Titular:</strong> HOMYNEST SERVICIOS ARQUITECTURA LIMITADA<br>
        <strong>N° de cuenta Vista:</strong> 12533822<br>
        <strong>RUT:</strong> 78.294.321-9<br>
        <strong>Banco:</strong> Global66<br>
        <strong>Mail comprobante:</strong> VENTAS+PAGOS@HOMYNEST.CL
      </div>
      <p style="${F}font-size:13px;margin-top:8px;text-align:justify">Cualquier modificación de diseño del módulo, se deberán anotar y aceptar vía e-mail. Si esta modificación o instrucción genera mayores gastos, éstos deberán ser visados, aceptados y pagados por el Mandante previo a su ejecución.</p>
    </div>

    <div style="margin-bottom:18px">
      <p style="${F}font-weight:700;margin-bottom:4px">Quinto: ENTREGA</p>
      <p style="text-align:justify;${F}font-size:14px">El módulo debe ser entregado listo para su instalación en 35 días hábiles, contado desde la aprobación del diseño final del módulo revisada con el arquitecto a cargo del producto y el pago final del 100% del anticipo, o a definir entre las partes.</p>
    </div>

    <div style="margin-bottom:18px">
      <p style="${F}font-weight:700;margin-bottom:4px">Sexto: LIMITACIÓN DE RESPONSABILIDAD</p>
      <p style="text-align:justify;${F}font-size:14px">HOMYNEST no se hace responsable por adicionales, tales como, permisos en la propiedad, dificultades del lugar de emplazamiento, como despejes y podas, nivelaciones de terreno, ejecución de caminos, empalmes, etc.</p>
    </div>

    <div style="margin-bottom:18px">
      <p style="${F}font-weight:700;margin-bottom:4px">Séptimo: TÉRMINO ANTICIPADO</p>
      <p style="${F}font-size:14px">Se puede dar término al contrato de manera inmediata, en los siguientes casos.</p>
      <ol style="${F}font-size:14px;line-height:1.7;padding-left:22px">
        <li style="margin-bottom:6px">Incumplimiento del contrato por cualquiera de las partes.</li>
        <li style="margin-bottom:6px">Entrega de los productos en mal estado y/o defectuosos.</li>
        <li style="margin-bottom:6px">Incumplimiento de pago del mandante.</li>
      </ol>
    </div>

    <div style="margin-bottom:18px">
      <p style="${F}font-weight:700;margin-bottom:4px">Octavo: OBLIGACIONES</p>
      <p style="${F}font-size:14px">Serán obligaciones de HOMYNEST las siguientes:</p>
      <ul style="${F}font-size:14px;line-height:1.7;padding-left:22px;list-style:disc">
        <li style="margin-bottom:8px;text-align:justify">Cumplir lo estipulado en el presente contrato, específicamente con las especificaciones técnicas, planos y presupuesto ofertado y aceptado por cliente.</li>
        <li style="text-align:justify">Respetar la GARANTÍA HOMYNEST, válida por 1 año contando desde la recepción conforme del módulo. Se hace presente que la GARANTÍA HOMYNEST contempla las reparaciones necesarias que pudieren suscitarse producto de defectos de construcción o fallas de material objeto del presente contrato, no así por su uso o elementos externos.</li>
      </ul>
    </div>

    <div style="margin-bottom:18px">
      <p style="${F}font-weight:700;margin-bottom:4px">Noveno: DOMICILIO Y JURISDICCIÓN</p>
      <p style="text-align:justify;${F}font-size:14px">Para todos los efectos legales del presente contrato, ambas partes fijan su domicilio en la Comuna de Pucón, sometiendo la jurisdicción a sus tribunales de justicia.</p>
    </div>

    <div style="margin-bottom:18px">
      <p style="${F}font-weight:700;margin-bottom:4px">Diez: EJEMPLARES</p>
      <p style="${F}font-size:14px">El presente contrato se firma digitalmente, en 2 ejemplares, de idéntico tenor.</p>
    </div>

    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:48px">
      <tr>
        <td width="45%" style="text-align:center;padding-top:16px;border-top:1px solid #1A1A1A">
          <div style="${F}font-weight:700;margin-top:8px">${escapeHTML(clientName)}</div>
          <div style="${F}font-size:12px;color:#666">RUT: ${escapeHTML(cRut)}</div>
        </td>
        <td width="10%"></td>
        <td width="45%" style="text-align:center;padding-top:16px;border-top:1px solid #1A1A1A">
          <div style="${F}font-weight:700;margin-top:8px">Cristóbal Letelier García</div>
          <div style="${F}font-size:12px;color:#666">RUT: 15.320.659-7<br>P.p. HOMYNEST Servicios Ltda.<br>78.294.321-9</div>
        </td>
      </tr>
    </table>

    <div style="margin-top:32px;border-top:1px solid #ccc;padding-top:16px">
      <div style="${F}font-weight:700;font-size:13px;margin-bottom:8px">Notas:</div>
      <ul style="padding-left:18px;list-style:none">
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ ${escapeHTML(notaTransporte)}</li>
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ El módulo incluye 15 puntos de apoyo básicos por módulo, nivelados en terreno (a excepción de terrenos complejos).</li>
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ Incluye modificaciones de diseño con Arquitecto.</li>
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ Se dejan en un extremo de los módulos puntos de red directos para empalme de luz, agua y fosa.</li>
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ No incluye provisión e instalación de fosa. (servicio aparte)</li>
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ No considera proyectos de especialidades (TE1 (luz), TC6 (gas), Factibilidad de Agua y Alcantarillado).</li>
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ No considera empalme eléctrico.</li>
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ No considera empalme a red de agua.</li>
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ No considera caminos ni obras exteriores en terreno.</li>
        <li style="${F}font-size:12px;line-height:1.7;margin-bottom:3px">_ No considera instalación de red de gas.</li>
      </ul>
    </div>

    <div style="height:6px;background:#2A4A47;margin-top:40px"></div>
  </td></tr>
</table>

</div>`;
}

function ContractDocument({ quote, contractData, liveUf, onBack, onEdit, shareFullEmail, sendingFullEmail, puedeEditar, onGuardarEditado, onRestaurar }) {
  const [editando, setEditando] = useState(false);
  const [frameKey, setFrameKey] = useState(0);
  const frameRef = useRef(null);
  const editado = quote.contratoEditado;
  const mostrarDocumento = editando || !!editado?.html;
  const htmlDocumento = editado?.html || buildFullDocumentHTML(quote, contractData, liveUf, "contrato");
  // Más de 2 s de diferencia: la cotización o sus datos cambiaron después de editar el contrato.
  const desactualizado = editado && (quote.updatedAt || 0) - editado.fecha > 2000;
  const guardarEdicion = () => { onGuardarEditado(serializarDocumento(frameRef.current)); setEditando(false); };
  const cancelarEdicion = () => { setEditando(false); setFrameKey((k) => k + 1); };
  const restaurar = () => {
    if (!confirm("¿Volver al contrato original? Se pierden los cambios hechos al texto.")) return;
    onRestaurar();
    setFrameKey((k) => k + 1);
  };

  const t = quote.totals;
  const precio = t.precio;
  const info = projectInfo(quote, liveUf);
  const clientName = quote.client.name || "";
  const cd = contractData || {};
  const cRut = cd.rut || "xx.xxx.xxx-x";
  const cDir = cd.direccion || "________________________";
  const cCiudad = cd.ciudad || "Pucón";
  const cFecha = cd.fechaContrato ? formatFechaContrato(cd.fechaContrato) : formatFechaContrato(new Date().toISOString().slice(0, 10));
  const notaTransporte = buildContractNotaTransporte(quote);

  const downloadFullHTML = () => {
    const html = documentoCompleto(quote, contractData, liveUf);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = clientName.replace(/[^\w\s]/g, "").replace(/\s+/g, "-").toLowerCase() || "cliente";
    a.download = `presupuesto-contrato-${safeName}-homynest.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      {(editando || editado) && (
        <div className="no-print" style={{ fontSize: 12, fontFamily: font, marginBottom: 8, color: editando ? P.accent : P.textMuted, fontWeight: editando ? 700 : 400 }}>
          {editando
            ? "Editando: haz clic en el texto del contrato para modificarlo."
            : `Contrato editado el ${new Date(editado.fecha).toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}. Se usa al descargar, enviar por mail y pasar a Proyectos.`}
        </div>
      )}
      {desactualizado && !editando && (
        <div className="no-print" style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "10px 12px", marginBottom: 10, fontSize: 12, color: "#92400E", fontFamily: font, lineHeight: 1.5 }}>
          La cotización o los datos del contrato cambiaron después de editar el texto. Revisa el contrato, o usa "Volver al original" para regenerarlo con los datos nuevos.
        </div>
      )}
      {mostrarDocumento ? (
        <DocFrame key={frameKey} html={htmlDocumento} editing={editando} frameRef={frameRef} />
      ) : (
      <div className="quote-doc" style={{ background: "#fff", overflow: "hidden", boxShadow: "0 4px 24px rgba(0,0,0,.1)", fontFamily: font, color: "#1A1A1A" }}>

        {/* Green bar */}
        <div style={{ height: 4, background: `linear-gradient(90deg, ${B.darkGreen}, ${B.green}, ${B.darkGreen})` }} />

        <div style={{ padding: "36px 40px" }}>
          {/* Title */}
          <h2 style={{ fontFamily: fontHeading, fontSize: 22, fontWeight: 800, textAlign: "center", margin: "0 0 4px", letterSpacing: "0.02em" }}>CONTRATO MÓDULOS</h2>
          <div style={{ fontFamily: fontHeading, fontSize: 15, fontWeight: 700, textAlign: "center", marginBottom: 6, color: P.accent }}>HOMYNEST&reg;</div>
          <div style={{ fontFamily: fontHeading, fontSize: 15, fontWeight: 700, textAlign: "center", marginBottom: 4 }}>y</div>
          <div style={{ fontFamily: fontHeading, fontSize: 15, fontWeight: 700, textAlign: "center", marginBottom: 24 }}>{clientName.toUpperCase()}</div>

          {/* Intro paragraph */}
          <p style={{ textAlign: "justify", marginBottom: 18, fontSize: 14, lineHeight: 1.7 }}>
            En {cCiudad}, a {cFecha}, entre <strong>{clientName}</strong>,
            cédula de identidad N° <strong>{cRut}</strong>,
            domiciliado/a para estos efectos en <strong>{cDir}</strong>,
            en adelante denominado/a indistintamente como "MANDANTE", y HOMYNEST Servicios Ltda,
            rut 78.294.321-9, representada por don Cristóbal Letelier García, cédula de identidad N° 15.320.659-7, arquitecto,
            domiciliado para estos efectos en camino pasarela Quelhue kilómetro 2, Comuna de Pucón,
            Región de la Araucanía, en adelante denominado indistintamente como "<strong>HOMYNEST</strong>",
            han convenido la compra del producto denominado "<strong>MÓDULO HOMYNEST</strong>",
            de acuerdo a los siguientes términos y condiciones:
          </p>

          {/* Primero */}
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Primero: OBJETO</p>
            <p style={{ textAlign: "justify", fontSize: 14 }}>
              {clientName} contrata los servicios de HOMYNEST,
              para comprar vivienda modular de <strong>{quote.mt2} m²</strong>, según planos y especificaciones técnicas aprobadas por el cliente.
            </p>
          </div>

          {/* Segundo */}
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Segundo: PRECIO</p>
            <p style={{ fontSize: 14 }}>El precio a pagar por módulos HOMYNEST, corresponde a la suma única y total de</p>
            <p style={{ textAlign: "center", fontSize: 22, fontWeight: 800, margin: "12px 0", color: B.darkGreen, fontFamily: fontHeading }}>{fmt(precio)} neto</p>
          </div>

          {/* Tercero */}
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Tercero: FORMA DE PAGO</p>
            <ol style={{ paddingLeft: 22, marginTop: 6, fontSize: 14, lineHeight: 1.7 }}>
              <li>Reserva diseño y planificación: <strong>$300.000</strong></li>
              <li>Reserva de cupo para fabricación: <strong>$1.700.000</strong></li>
              <li>Inicio fabricación: <strong>50% del monto total</strong>, incluyendo ambos pagos anteriores de reserva.</li>
              <li>Estado de avance 1: <strong>25% una vez instaladas las ventanas</strong>.</li>
              <li>Entrega de los módulos: <strong>25% saliendo los módulos del taller</strong>.</li>
              <li>Garantía de entrega: Se establece una fecha de 15 días para revisión de detalles finales de los módulos por parte del mandante. HOMYNEST se hará cargo de las postventas revisadas y se fijará una revisión final para la obtención del VB° del mandante.</li>
              <li>Transferencias a la siguiente cuenta bancaria:</li>
            </ol>
            <div style={{ background: "#F5F1E8", borderRadius: 8, padding: "14px 18px", margin: "10px 0", fontSize: 13, lineHeight: 1.8 }}>
              <strong>Titular:</strong> HOMYNEST SERVICIOS ARQUITECTURA LIMITADA<br />
              <strong>N° cuenta Vista:</strong> 12533822<br />
              <strong>RUT:</strong> 78.294.321-9<br />
              <strong>Banco:</strong> Global66<br />
              <strong>Mail comprobante:</strong> VENTAS+PAGOS@HOMYNEST.CL
            </div>
            <p style={{ fontSize: 13, marginTop: 8, textAlign: "justify" }}>
              Cualquier modificación de diseño del módulo, se deberán anotar y aceptar vía e-mail.
              Si esta modificación genera mayores gastos, éstos deberán ser visados, aceptados y pagados por el Mandante previo a su ejecución.
            </p>
          </div>

          {/* Quinto */}
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Quinto: ENTREGA</p>
            <p style={{ textAlign: "justify", fontSize: 14 }}>
              El módulo debe ser entregado listo para su instalación en 35 días hábiles,
              contado desde la aprobación del diseño final del módulo revisada con el arquitecto a cargo
              del producto y el pago final del 100% del anticipo, o a definir entre las partes.
            </p>
          </div>

          {/* Sexto */}
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Sexto: LIMITACIÓN DE RESPONSABILIDAD</p>
            <p style={{ textAlign: "justify", fontSize: 14 }}>
              HOMYNEST no se hace responsable por adicionales, tales como, permisos en la propiedad,
              dificultades del lugar de emplazamiento, como despejes y podas, nivelaciones de terreno, ejecución de caminos, empalmes, etc.
            </p>
          </div>

          {/* Séptimo */}
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Séptimo: TÉRMINO ANTICIPADO</p>
            <ol style={{ paddingLeft: 22, fontSize: 14, lineHeight: 1.7 }}>
              <li>Incumplimiento del contrato por cualquiera de las partes.</li>
              <li>Entrega de los productos en mal estado y/o defectuosos.</li>
              <li>Incumplimiento de pago del mandante.</li>
            </ol>
          </div>

          {/* Octavo */}
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Octavo: OBLIGACIONES</p>
            <ul style={{ paddingLeft: 22, fontSize: 14, lineHeight: 1.7, listStyleType: "disc" }}>
              <li style={{ marginBottom: 8, textAlign: "justify" }}>Cumplir lo estipulado en el presente contrato, específicamente con las especificaciones técnicas, planos y presupuesto ofertado y aceptado por cliente.</li>
              <li style={{ textAlign: "justify" }}>Respetar la GARANTÍA HOMYNEST, válida por 1 año contando desde la recepción conforme del módulo. Se hace presente que la GARANTÍA HOMYNEST contempla las reparaciones necesarias que pudieren suscitarse producto de defectos de construcción o fallas de material objeto del presente contrato, no así por su uso o elementos externos.</li>
            </ul>
          </div>

          {/* Noveno */}
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Noveno: DOMICILIO Y JURISDICCIÓN</p>
            <p style={{ textAlign: "justify", fontSize: 14 }}>
              Para todos los efectos legales del presente contrato, ambas partes fijan su domicilio en la Comuna de Pucón, sometiendo la jurisdicción a sus tribunales de justicia.
            </p>
          </div>

          {/* Diez */}
          <div style={{ marginBottom: 28 }}>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>Diez: EJEMPLARES</p>
            <p style={{ fontSize: 14 }}>El presente contrato se firma digitalmente, en 2 ejemplares, de idéntico tenor.</p>
          </div>

          {/* Firmas */}
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 48, gap: 40 }}>
            <div style={{ flex: 1, textAlign: "center", paddingTop: 16, borderTop: "1px solid #1A1A1A" }}>
              <div style={{ fontWeight: 700, marginTop: 8 }}>{clientName}</div>
              <div style={{ fontSize: 12, color: "#666" }}>RUT: {cRut}</div>
            </div>
            <div style={{ flex: 1, textAlign: "center", paddingTop: 16, borderTop: "1px solid #1A1A1A" }}>
              <div style={{ fontWeight: 700, marginTop: 8 }}>Cristóbal Letelier García</div>
              <div style={{ fontSize: 12, color: "#666" }}>RUT: 15.320.659-7<br />P.p. HOMYNEST Servicios Ltda.<br />78.294.321-9</div>
            </div>
          </div>

          {/* Notas */}
          <div style={{ marginTop: 32, borderTop: "1px solid #ccc", paddingTop: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>Notas:</div>
            <ul style={{ paddingLeft: 18, listStyle: "none", fontSize: 12, lineHeight: 1.7 }}>
              {[
                notaTransporte,
                "El módulo incluye 15 puntos de apoyo básicos por módulo, nivelados en terreno (a excepción de terrenos complejos).",
                "Incluye modificaciones de diseño con Arquitecto.",
                "Se dejan en un extremo de los módulos puntos de red directos para empalme de luz, agua y fosa.",
                "No incluye provisión e instalación de fosa. (servicio aparte)",
                "No considera proyectos de especialidades (TE1 (luz), TC6 (gas), Factibilidad de Agua y Alcantarillado).",
                "No considera empalme eléctrico.",
                "No considera empalme a red de agua.",
                "No considera caminos ni obras exteriores en terreno.",
                "No considera instalación de red de gas.",
              ].map((note, i) => <li key={i} style={{ marginBottom: 3 }}>_{note}</li>)}
            </ul>
          </div>

          {/* Anexos */}
          {((quote.extras && Object.keys(quote.extras).length > 0) || (quote.customExtras && quote.customExtras.length > 0) || cd.notas) && (
            <div style={{ marginTop: 32, borderTop: "2px solid #1A1A1A", paddingTop: 20 }}>
              <p style={{ fontWeight: 800, fontSize: 15, marginBottom: 14, textTransform: "uppercase", letterSpacing: "0.05em" }}>Anexos</p>

              {((quote.extras && Object.keys(quote.extras).length > 0) || (quote.customExtras && quote.customExtras.length > 0)) && (
                <div style={{ marginBottom: 18 }}>
                  <p style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>Adicionales al presupuesto:</p>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                    <thead>
                      <tr style={{ borderBottom: "1.5px solid #1A1A1A" }}>
                        <th style={{ textAlign: "left", padding: "6px 0", fontWeight: 700 }}>Ítem</th>
                        <th style={{ textAlign: "center", padding: "6px 8px", fontWeight: 700 }}>Detalle</th>
                        <th style={{ textAlign: "right", padding: "6px 0", fontWeight: 700 }}>Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quote.extras && Object.entries(quote.extras).map(([eid, v]) => {
                        const def = EXTRAS.find((e) => e.id === eid);
                        return def ? (
                          <tr key={eid} style={{ borderBottom: "1px solid #E5E5E5" }}>
                            <td style={{ padding: "8px 0" }}>{def.label}</td>
                            <td style={{ padding: "8px 8px", textAlign: "center" }}>{v.qty} {def.unit}</td>
                            <td style={{ padding: "8px 0", textAlign: "right", fontWeight: 600 }}>{fmt(v.qty * v.price)} + IVA</td>
                          </tr>
                        ) : null;
                      })}
                      {quote.customExtras && quote.customExtras.map((ce, i) => (
                        <tr key={`ce-${i}`} style={{ borderBottom: "1px solid #E5E5E5" }}>
                          <td style={{ padding: "8px 0" }}>{ce.name}</td>
                          <td style={{ padding: "8px 8px", textAlign: "center" }}>—</td>
                          <td style={{ padding: "8px 0", textAlign: "right", fontWeight: 600 }}>{fmt(ce.value)} + IVA</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ borderTop: "1.5px solid #1A1A1A" }}>
                        <td colSpan={2} style={{ padding: "10px 0", fontWeight: 800 }}>Total adicionales</td>
                        <td style={{ padding: "10px 0", textAlign: "right", fontWeight: 800 }}>
                          {fmt(
                            Object.entries(quote.extras || {}).reduce((s, [, v]) => s + v.qty * v.price, 0) +
                            (quote.customExtras || []).reduce((s, ce) => s + (ce.value || 0), 0)
                          )} + IVA
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                  <p style={{ fontSize: 11, color: "#666", marginTop: 8, fontStyle: "italic" }}>* Estos ítems se cotizan por separado del presupuesto principal del contrato.</p>
                </div>
              )}

              {cd.notas && (
                <div style={{ marginTop: 14 }}>
                  <p style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Nota:</p>
                  <p style={{ fontSize: 13, lineHeight: 1.7, whiteSpace: "pre-wrap", textAlign: "justify" }}>{cd.notas}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Action buttons */}
      <div className="no-print" style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <button
          onClick={onBack}
          style={{ flex: 1, background: "transparent", color: B.darkGreen, border: `2px solid ${B.darkGreen}`, padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: "pointer" }}
        >
          ← Volver al Presupuesto
        </button>
        {editando ? (
          <>
            <button onClick={cancelarEdicion} style={{ flex: 1, background: "transparent", color: P.textMuted, border: `1px solid ${P.border}`, padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: "pointer" }}>
              Cancelar
            </button>
            <button onClick={guardarEdicion} style={{ flex: 1, background: P.success, color: "#fff", border: "none", padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: "pointer" }}>
              Guardar cambios
            </button>
          </>
        ) : puedeEditar && (
          <>
            <button onClick={() => setEditando(true)} style={{ flex: 1, background: B.darkGreen, color: "#fff", border: "none", padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: "pointer" }}>
              Editar contrato
            </button>
            {editado && (
              <button onClick={restaurar} style={{ flex: 1, background: "transparent", color: P.warn, border: `1px solid ${P.warn}`, padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: "pointer" }}>
                Volver al original
              </button>
            )}
          </>
        )}
        {puedeEditar && (
          <button
            onClick={onEdit}
            style={{ flex: 1, background: P.cardAlt, color: P.text, border: `1px solid ${P.border}`, padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: "pointer" }}
          >
            Editar datos
          </button>
        )}
        <button
          onClick={() => window.print()}
          style={{ flex: 1, background: B.darkGreen, color: "#fff", border: "none", padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: "pointer" }}
        >
          Imprimir / PDF
        </button>
        <button
          onClick={downloadFullHTML}
          style={{ flex: 1, background: P.accent, color: "#fff", border: "none", padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: "pointer" }}
        >
          Descargar Presupuesto + Contrato
        </button>
        {puedeEditar && (
          <button
            onClick={shareFullEmail}
            disabled={sendingFullEmail}
            style={{ flex: 1, background: "#4A90D9", color: "#fff", border: "none", padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: sendingFullEmail ? "wait" : "pointer", opacity: sendingFullEmail ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
            {sendingFullEmail ? "Creando borrador..." : `Enviar presupuesto y contrato por Email${quote.client.email ? ` — ${quote.client.email}` : ""}`}
          </button>
        )}
      </div>
    </div>
  );
}

export default function QuoteView() {
  const { id, code } = useParams();
  const navigate = useNavigate();
  const { uf: liveUf } = useUf();
  const [quote, setQuote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isShared, setIsShared] = useState(false);
  const [section, setSection] = useState("presupuesto");
  const [editingTerms, setEditingTerms] = useState(false);
  const [tempTerms, setTempTerms] = useState([]);
  const [editingHeader, setEditingHeader] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [saved, setSaved] = useState(false);
  const [tempHeader, setTempHeader] = useState("");
  const [tempValidez, setTempValidez] = useState("");
  const [tempUf, setTempUf] = useState("");
  const [formProyecto, setFormProyecto] = useState(null);
  const [contractData, setContractData] = useState({
    rut: "", direccion: "", ciudad: "Pucón", fechaContrato: new Date().toISOString().slice(0, 10), notas: "",
  });
  const [contractGenerated, setContractGenerated] = useState(false);
  const [sendingFullEmail, setSendingFullEmail] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [sendingProject, setSendingProject] = useState(false);

  useEffect(() => {
    async function loadQuote() {
      let q = id ? storage.get(id) : null;
      const params = new URLSearchParams(window.location.search);
      const dParam = params.get("d");
      const isCloud = params.get("cloud") === "1";
      const hasHash = window.location.hash.length > 1;
      let shared = !!(code || dParam || hasHash);

      // Cargar desde la nube si viene con ?cloud=1
      if (!q && isCloud && id) {
        try {
          const cloudData = await cloudStorage.getQuote(id);
          if (cloudData && cloudData.quote) {
            q = cloudData.quote;
            if (cloudData.contractData && Object.keys(cloudData.contractData).length > 0) {
              setContractData(cloudData.contractData);
            }
          }
        } catch {}
      }

      if (!q && code) {
        try {
          const resp = await fetch(`/api/share?code=${code}`);
          if (resp.ok) q = await resp.json();
        } catch {}
      }

      if (!q && (dParam || hasHash)) {
        if (dParam) {
          try {
            const decompressed = LZString.decompressFromEncodedURIComponent(dParam);
            q = decompressed ? JSON.parse(decompressed) : null;
          } catch {}
        }
        if (!q && hasHash) {
          try {
            const raw = window.location.hash.slice(1);
            const decompressed = LZString.decompressFromEncodedURIComponent(raw);
            q = decompressed ? JSON.parse(decompressed) : null;
          } catch {}
          if (!q) {
            try {
              q = JSON.parse(decodeURIComponent(escape(atob(window.location.hash.slice(1)))));
            } catch {}
          }
        }
      }
      if (q && q.n && !q.client) {
        q = reconstructCompactQuote(q);
      }
      setIsShared(shared);
      if (q) {
        if (!q.terms) q.terms = [...DEFAULT_TERMS];
        if (!q.headerText) q.headerText = DEFAULT_HEADER_TEXT;
        if (!q.validez) q.validez = DEFAULT_VALIDEZ;
        if (q.contractData) {
          setContractData((prev) => ({ ...prev, ...q.contractData }));
        }
        setQuote(q);
        setTempTerms([...q.terms]);
        setTempHeader(q.headerText);
        setTempValidez(q.validez);
      }
      setLoading(false);
    }
    loadQuote();
  }, [id, code]);

  useEffect(() => {
    if (!quote) return;
    let io;
    const setup = () => {
      const els = document.querySelectorAll(".reveal:not(.reveal-in)");
      if (els.length === 0) return;
      try {
        io = new IntersectionObserver(
          (entries) => { entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("reveal-in"); io.unobserve(e.target); } }); },
          { threshold: 0.1 }
        );
        els.forEach((el) => io.observe(el));
      } catch {}
    };
    setup();
    const retry = setTimeout(() => { setup(); }, 500);
    const fallback = setTimeout(() => { document.querySelectorAll(".reveal:not(.reveal-in)").forEach((el) => el.classList.add("reveal-in")); }, 1000);
    return () => { clearTimeout(retry); clearTimeout(fallback); io?.disconnect(); };
  }, [quote, section]);

  const saveDraft = () => {
    if (!quote) return;
    const q = { ...quote, contractData };
    storage.save(q);
    setQuote(q);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  // touch: marca la cotización como modificada (updatedAt), lo que habilita "Actualizar en Proyectos".
  const saveEdits = (updates, touch = true) => {
    if (!quote) return;
    const updated = { ...quote, ...(touch ? { updatedAt: Date.now() } : {}), ...updates, contractData };
    storage.save(updated);
    setQuote(updated);
  };

  useEffect(() => {
    if (!quote || !quote.id || isShared) return;
    const t = setTimeout(() => {
      const norm = (cd) => ["rut", "direccion", "ciudad", "fechaContrato", "notas"].map((k) => cd?.[k] ?? "").join("|");
      const cambio = norm(contractData) !== norm(quote.contractData) && (quote.contractData || contractData.rut || contractData.direccion);
      const q = { ...quote, contractData, ...(cambio ? { updatedAt: Date.now() } : {}) };
      storage.save(q);
      if (cambio) setQuote(q);
    }, 600);
    return () => clearTimeout(t);
  }, [contractData]);

  const saveTerms = () => { saveEdits({ terms: tempTerms }); setEditingTerms(false); };
  const cancelTerms = () => { setTempTerms([...quote.terms]); setEditingTerms(false); };
  const openHeaderEdit = () => { setTempUf(fmtUf(ufM2De(quote))); setTempValidez(quote.validez); setEditingHeader(true); };
  const saveHeader = () => {
    const uf = parseFloat(String(tempUf).replace(",", "."));
    if (!esAdicionales(quote) && !(uf > 0)) { alert("Ingresa un valor de UF por m² válido."); return; }
    const ufUpdate = esAdicionales(quote) ? {} : quote.quoteType === "casa" ? { casa: { ...quote.casa, ufVenta: uf } } : { ufM2: uf };
    saveEdits({ ...ufUpdate, validez: tempValidez });
    setEditingHeader(false);
  };
  const cancelHeader = () => setEditingHeader(false);

  const montoTexto = (n) => Math.round(n || 0).toLocaleString("es-CL");
  const leerMonto = (s) => parseInt(String(s).replace(/\D/g, ""), 10) || 0;

  const openProyectoEdit = () => {
    const tx = textosPresupuesto(quote, projectInfo(quote, liveUf));
    setFormProyecto({ ...tx, cliente: quote.client.name || "", precioTabla: montoTexto(tx.precioTabla), precioOferta: montoTexto(quote.totals.precio) });
  };

  const saveProyectoEdit = () => {
    const f = formProyecto;
    const precio = leerMonto(f.precioOferta);
    if (!precio) { alert("Ingresa un precio oferta válido."); return; }
    // Solo se guarda lo que difiere de lo calculado: así lo no editado sigue los cambios de la cotización.
    const calculado = textosPresupuesto({ ...quote, presupuestoEdit: undefined }, projectInfo(quote, liveUf));
    const edit = {};
    ["titulo", "ubicacion", "construccion", "arquitecto", "desc1", "desc2", "cantidad"].forEach((k) => {
      if (f[k].trim() !== String(calculado[k])) edit[k] = f[k].trim();
    });
    const precioTabla = leerMonto(f.precioTabla);
    if (precioTabla !== Math.round(calculado.precioTabla)) edit.precioTabla = precioTabla;
    const updates = { presupuestoEdit: edit, client: { ...quote.client, name: f.cliente.trim() || quote.client.name } };
    if (precio !== quote.totals.precio) {
      const costo = quote.totals.costoTotal || 0;
      updates.totals = { ...quote.totals, precio, ganancia: precio - costo, margen: precio > 0 ? ((precio - costo) / precio) * 100 : 0 };
      if (quote.casa) updates.casa = { ...quote.casa, precioOferta: precio };
    }
    saveEdits(updates);
    setFormProyecto(null);
  };

  const restaurarProyecto = () => {
    if (!confirm("¿Volver a los textos calculados del presupuesto? El cliente y el precio oferta no cambian.")) return;
    saveEdits({ presupuestoEdit: undefined });
    setFormProyecto(null);
  };

  const handleImageUpload = (file, maxW = 1200) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxW / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.75));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });

  const uploadPlano = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUri = await handleImageUpload(file, 1400);
    saveEdits({ customPlano: dataUri });
  };

  const removePlano = () => saveEdits({ customPlano: null });

  const uploadGaleriaPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUri = await handleImageUpload(file, 1200);
    const current = quote.customGaleria || [];
    saveEdits({ customGaleria: [...current, { src: dataUri, caption: file.name.replace(/\.[^.]+$/, "") }] });
  };

  const removeGaleriaPhoto = (idx) => {
    const updated = (quote.customGaleria || []).filter((_, i) => i !== idx);
    saveEdits({ customGaleria: updated });
  };

  if (loading) return <div style={{ color: P.textDim, textAlign: "center", padding: 40, fontFamily: font }}>Cargando cotización...</div>;
  if (!quote) return (
    <div style={{ textAlign: "center", padding: 40, fontFamily: font }}>
      <div style={{ color: P.warn, marginBottom: 16 }}>No se encontró esta cotización</div>
      <button onClick={() => navigate("/")} style={{ background: P.card, border: `1px solid ${P.border}`, color: P.text, padding: "10px 16px", borderRadius: 8, cursor: "pointer", fontFamily: font }}>Volver</button>
    </div>
  );

  const shareData = (() => {
    if (!quote) return {};
    const { terms, headerText, validez, customPlano, customGaleria, contratoEditado, ...rest } = quote;
    return rest;
  })();
  const shareUrl = typeof window !== "undefined"
    ? `${window.location.origin}/cotizacion/${quote.id}?d=${LZString.compressToEncodedURIComponent(JSON.stringify(shareData))}`
    : "";

  const postShare = async (payload) => {
    const resp = await fetch("/api/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) return null;
    const { url } = await resp.json();
    return url;
  };

  // Vercel rechaza bodies > 4,5 MB: si la galería no cabe, se envía sin ella pero con el plano.
  // extra: campos solo para el link (p. ej. contratoVisible al enviar presupuesto + contrato).
  const getShortUrl = async (extra = {}) => {
    const base = { ...quote, ...extra };
    const { customGaleria, ...sinGaleria } = base;
    const intentos = customGaleria?.length ? [base, sinGaleria, { ...shareData, ...extra }] : [base, { ...shareData, ...extra }];
    for (const payload of intentos) {
      try {
        const url = await postShare(payload);
        if (url) return url;
      } catch {}
    }
    return shareUrl;
  };

  const copyLink = async () => {
    try {
      const url = await getShortUrl();
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { prompt("Copia el link manualmente:", shareUrl); }
  };

  const shareNative = async () => {
    const url = await getShortUrl();
    const total = fmt(quote.totals.precio);
    const text = `Cotización HomyNest\n${quote.modelName} · ${quote.mt2} m²\nTotal: ${total} + IVA`;
    if (navigator.share) {
      try { await navigator.share({ title: `Cotización HomyNest — ${quote.client.name}`, text, url }); } catch {}
    } else {
      try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch {}
    }
  };

  const shareWA = async () => {
    const url = await getShortUrl();
    const total = fmt(quote.totals.precio);
    const logLine = quote.comuna
      ? esZonaIncluida(quote.comuna)
        ? `\n🚚 *Logística ${quote.comuna.nombre}:* Incluido`
        : `\n🚚 *Logística ${quote.comuna.nombre}:* ${fmt(quote.totals.totalLog)} (aparte)`
      : "";
    const firstName = (quote.client.name || "").split(" ")[0];
    const msg = `*Cotización HomyNest N° ${quote.quoteNumber || quote.id}*\n\nHola ${firstName},\n\nAdjunto tu cotización:\n\n${esAdicionales(quote) ? `📐 *Proyecto:* ${quote.modelName}` : `📐 *Modelo:* ${quote.modelName}\n📏 *Superficie:* ${quote.mt2} m²`}\n💰 *Total:* ${total} + IVA${logLine}\n\n🔗 Ver presupuesto completo:\n${url}\n\nCualquier duda me avisas.\n\nSaludos,\n*Cristóbal Letelier*\nHomyNest`;
    const phone = quote.client.phone ? quote.client.phone.replace(/[^\d]/g, "") : "";
    window.open(phone ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const shareEmail = async () => {
    setSendingEmail(true);
    try {
      const url = await getShortUrl();
      try {
        const { terms, headerText, validez, customPlano, customGaleria, contratoEditado, ...data } = quote;
        const res = await fetch(SHEETS_WEBHOOK, {
          method: "POST",
          body: JSON.stringify({ ...data, quoteUrl: url, action: "draft" }),
        });
        const result = await res.json();
        if (result && result.draftUrl) {
          window.open(result.draftUrl, "_blank");
          return;
        }
      } catch {}
      const total = fmt(quote.totals.precio);
      const email = quote.client.email || "";
      const firstName = (quote.client.name || "").split(" ")[0];
      const subject = `Cotización HomyNest - ${quote.modelName}`;
      const body = `Hola ${firstName},\n\nGracias por tu interés en HomyNest. Te comparto tu presupuesto personalizado:\n\n${esAdicionales(quote) ? `Proyecto: ${quote.modelName}` : `Modelo: ${quote.modelName}\nSuperficie: ${quote.mt2} m²`}\nTotal: ${total} + IVA\n\nVer presupuesto completo:\n${url}\n\nQuedamos atentos a tus comentarios.\n\nSaludos,\nCristóbal Letelier - HomyNest\nventas@homynest.cl | www.homynest.cl`;
      window.open(`https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`, "_blank");
    } finally {
      setSendingEmail(false);
    }
  };

  const shareFullEmail = async () => {
    setSendingFullEmail(true);
    const win = window.open("about:blank", "_blank");
    try {
      // El link del mail muestra al cliente el botón "Ver Contrato".
      const url = await getShortUrl({ contratoVisible: true, contractData });
      // Con contrato editado se adjunta el documento completo (presupuesto + contrato editado), no la versión de mail.
      const html = quote.contratoEditado?.html ? documentoCompleto(quote, contractData, liveUf) : buildEmailHTML(quote, contractData, liveUf, url);
      const htmlBase64 = btoa(unescape(encodeURIComponent(html)));
      let draftOpened = false;
      try {
        const { terms, headerText, validez, customPlano, customGaleria, contratoEditado, ...data } = quote;
        const res = await fetch(SHEETS_WEBHOOK, {
          method: "POST",
          body: JSON.stringify({ ...data, quoteUrl: url, action: "draftContract", htmlFile: htmlBase64 }),
        });
        const result = await res.json();
        if (result && result.draftUrl && win) {
          win.location.href = result.draftUrl;
          draftOpened = true;
        }
      } catch {}
      if (!draftOpened) {
        const total = fmt(quote.totals.precio);
        const email = quote.client.email || "";
        const firstName = (quote.client.name || "").split(" ")[0];
        const subject = `Presupuesto y Contrato HomyNest - ${quote.modelName}`;
        const body = `Hola ${firstName},\n\nGracias por tu interés en HomyNest. Adjunto encontrarás tu presupuesto y contrato.\n\n${esAdicionales(quote) ? `Proyecto: ${quote.modelName}` : `Modelo: ${quote.modelName}\nSuperficie: ${quote.mt2} m²`}\nTotal: ${total} + IVA\n\nVer presupuesto completo:\n${url}\n\nPor favor, revisa el documento adjunto y no dudes en contactarnos ante cualquier consulta.\n\nSaludos,\nCristóbal Letelier - HomyNest\nventas@homynest.cl | www.homynest.cl`;
        if (win) {
          win.location.href = `https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        }
      }
      // Guardar cotización + contrato en la nube
      cloudStorage.saveQuote(quote, contractData, htmlBase64).catch(() => {});
      // Sin clave en este dispositivo se omite: la lista de Proyectos lo importa luego desde la nube.
      if (projectsKey.get() && contractData.rut && contractData.direccion) {
        upsertFromQuote(quote, contractData, docsParaProyecto(quote, contractData, liveUf))
          .then((p) => saveEdits({ projectId: p.id, projectSyncedAt: Date.now() }, false))
          .catch(() => {});
      }
    } finally {
      setSendingFullEmail(false);
    }
  };

  const contratoCompleto = !!(contractData.rut && contractData.direccion);

  // Presupuesto de adicionales → plataforma de proyectos cerrados, donde se elige el proyecto del cliente.
  // Va en el #hash (no llega al servidor ni a los registros); la plataforma pide su contraseña para guardarlo.
  const agregarAdicionalAProyecto = () => {
    const partidas = (quote.partidas || []).map((p) => {
      const cant = `${String(p.cantidad).replace(".", ",")} ${p.unidad || ""}`.trim();
      const detalle = cant === "1 un" ? "" : `\n${cant} × ${fmt(p.precioUnit || 0)}`;
      return { nombre: `${p.nombre}${detalle}`, monto: Math.round((p.cantidad || 0) * (p.precioUnit || 0)) };
    });
    const datos = {
      v: 1,
      cotizacion: quote.id,
      numero: String(quote.quoteNumber || ""),
      cliente: quote.client?.name || "",
      nombre: quote.modelName || "Proyectos adicionales",
      fecha: new Date(quote.updatedAt || quote.createdAt || Date.now()).toLocaleDateString("sv-SE", { timeZone: "America/Santiago" }),
      monto: Math.round(quote.totals?.precio || 0),
      partidas,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(datos));
    let bin = "";
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    window.open(`${PROYECTOS_CERRADOS_URL}/agregar-adicional#d=${b64}`, "_blank", "noopener");
  };

  const sendToProjects = async () => {
    if (!contratoCompleto) {
      alert("Primero completa los datos del contrato (RUT y dirección del cliente).");
      setSection("contrato");
      setContractGenerated(false);
      return;
    }
    setSendingProject(true);
    const conClave = async (fn) => {
      try {
        return await fn();
      } catch (e) {
        if (!(e instanceof AuthError)) throw e;
        const k = prompt("Clave de proyectos:");
        if (!k) return undefined;
        projectsKey.set(k.trim());
        return await fn();
      }
    };
    try {
      const id = quote.projectId || projectIdFor(quote.id);
      const existente = await conClave(() => projectsApi.get(id));
      if (existente === undefined) return;
      if (existente) {
        const enProyecto = (existente.quoteIds || [existente.quoteId]).includes(quote.id);
        const sincronizado = quote.projectSyncedAt || existente.documentos?.[0]?.fecha || 0;
        const cambio = !enProyecto || (quote.updatedAt || quote.createdAt || 0) > sincronizado;
        if (!cambio) {
          if (!quote.projectId) saveEdits({ projectId: id }, false);
          navigate(`/proyectos/${id}`);
          return;
        }
      }
      // Proyecto nuevo, o versión nueva (cotización modificada o "Volumen 2") del mismo proyecto.
      const project = await conClave(() => upsertFromQuote({ ...quote, projectId: id }, contractData, docsParaProyecto(quote, contractData, liveUf)));
      if (!project) return;
      saveEdits({ projectId: project.id, projectSyncedAt: Date.now() }, false);
      navigate(`/proyectos/${project.id}`);
    } catch (e) {
      alert(e instanceof AuthError ? "Clave de proyectos incorrecta." : "No se pudo enviar a Proyectos: " + e.message);
    } finally {
      setSendingProject(false);
    }
  };

  const downloadHTML = () => {
    const html = buildStandaloneHTML(quote, liveUf);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = quote.client.name.replace(/[^\w\s]/g, "").replace(/\s+/g, "-").toLowerCase() || "cliente";
    a.download = `cotizacion-${safeName}-${quote.quoteNumber || quote.id}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportToSheets = async () => {
    if (!quote || exporting) return;
    setExporting(true);
    try {
      const b = quote.totals?.breakdown || {};
      const extrasTotal = Object.entries(quote.extras || {}).reduce((s, [, v]) => s + v.qty * v.price, 0);
      const customTotal = (quote.customExtras || []).reduce((s, ce) => s + (ce.value || 0), 0);
      const extrasDetalle = [
        ...Object.entries(quote.extras || {}).map(([eid, v]) => {
          const def = EXTRAS.find((e) => e.id === eid);
          return def ? `${def.label} (${v.qty} ${def.unit})` : eid;
        }),
        ...(quote.customExtras || []).map((ce) => ce.name),
      ].filter(Boolean).join(", ");

      const extrasList = [
        ...Object.entries(quote.extras || {}).map(([eid, v]) => {
          const def = EXTRAS.find((e) => e.id === eid);
          return { name: def ? `${def.label} — ${v.qty} ${def.unit}` : eid, value: v.qty * v.price };
        }),
        ...(quote.customExtras || []).filter((ce) => ce.name && ce.value).map((ce) => ({ name: ce.name, value: ce.value })),
      ];

      const it = quote.items || {};
      const modulos = [
        { name: "3×6 c+b (18 m²)", qty: it.m3x6bc || 0, unit: C.m3x6bc },
        { name: "3×6 c/baño (18 m²)", qty: it.m3x6b || 0, unit: C.m3x6b },
        { name: "3×6 vacío (18 m²)", qty: it.m3x6v || 0, unit: C.m3x6v },
        { name: "3,5×7 c+b (24,5 m²)", qty: it.m35x7bc || 0, unit: C.m35x7bc },
        { name: "3,5×7 c/baño (24,5 m²)", qty: it.m35x7b || 0, unit: C.m35x7b },
        { name: "3,5×7 solo (24,5 m²)", qty: it.m35x7v || 0, unit: C.m35x7v },
        { name: "3×7,5 c+b (22,5 m²)", qty: it.m3x75bc || 0, unit: C.m3x75bc },
        { name: "3×10 c+b (30 m²)", qty: it.m3x10bc || 0, unit: C.m3x10bc },
        { name: "3×15 c+b (45 m²)", qty: it.m3x15bc || 0, unit: C.m3x15bc },
      ].filter((m) => m.qty > 0).map((m) => ({ name: `${m.name} × ${m.qty}`, value: m.qty * m.unit }));

      const row = {
        action: "exportProject",
        quoteId: quote.id,
        quoteNumber: quote.quoteNumber || "",
        fecha: new Date().toISOString().slice(0, 10),
        cliente: quote.client?.name || "",
        rut: quote.contractData?.rut || "",
        comuna: quote.comuna?.nombre || "",
        modelo: quote.modelName || "",
        mt2: quote.mt2 || 0,
        precioVenta: quote.totals?.precio || 0,
        costoTotal: quote.totals?.costoTotal || 0,
        fabricacion: b.fabricacion || 0,
        modulosList: modulos,
        add50: b.add50 || 0,
        cantAdd50: it.cant50 || 0,
        estructura: b.estruct || 0,
        descMuro: b.descMuro || 0,
        cocina: b.cocina || 0,
        banos: b.banos || 0,
        cantBanos: it.banos || 0,
        ventanas: b.ventanas || 0,
        hojalateria: b.hojalateria || 0,
        apoyos: b.apoyos || 0,
        cantApoyos: it.cantApoyos || 0,
        viaticos: b.viaticos || 0,
        transporte: quote.comuna?.transporte || 0,
        izaje: quote.comuna?.izaje || 0,
        adicionales: extrasTotal + customTotal,
        extrasList: extrasList,
        ganancia: quote.totals?.ganancia || 0,
        margen: quote.totals?.margen ? Math.round(quote.totals.margen * 10) / 10 : 0,
      };

      const res = await fetch(SHEETS_WEBHOOK, {
        method: "POST",
        body: JSON.stringify(row),
      });
      const data = await res.json();
      if (data.status === "ok") {
        setExported(true);
        setTimeout(() => setExported(false), 4000);
      } else {
        alert("Error al exportar: " + (data.message || "Error desconocido"));
      }
    } catch (e) {
      alert("Error de conexión al exportar");
    } finally {
      setExporting(false);
    }
  };

  const t = quote.totals;
  const info = projectInfo(quote, liveUf);
  const tx = textosPresupuesto(quote, info);
  const adic = esAdicionales(quote);
  const descLabel = info.isCasa ? "Casa" : "Módulo";
  const headerLine = `Valor establecido "llave en mano" de ${fmtUf(ufM2De(quote))} UF por metro cuadrado. UF al día: ${fmt(liveUf)}`;
  const clientLocation = quote.comuna ? `${quote.comuna.nombre}, ${quote.comuna.region}` : "";

  return (
    <>
      <style>{`
        @keyframes fadeUp { from { opacity:0; transform:translateY(24px); } to { opacity:1; transform:translateY(0); } }
        .reveal { opacity:0; transform:translateY(24px); transition:opacity .7s cubic-bezier(.16,1,.3,1), transform .7s cubic-bezier(.16,1,.3,1); }
        .reveal-in { opacity:1; transform:translateY(0); }
        .edit-hover:hover { background: rgba(255,255,255,0.08) !important; }
        @media print { .no-print { display:none !important; } body, html { background:white !important; } .quote-doc { background:white !important; box-shadow:none !important; } .reveal { opacity:1 !important; transform:none !important; } }
        @media (max-width: 640px) {
          .quote-outer { padding: 8px 4px 28px !important; }
          .quote-doc .green-header-inner { padding: 18px 14px 16px !important; }
          .quote-doc .brand-row { flex-direction: column !important; align-items: flex-start !important; gap: 4px !important; margin-bottom: 10px !important; }
          .quote-doc .brand-name { font-size: 20px !important; }
          .quote-doc .brand-web { font-size: 13px !important; opacity: 0.8; }
          .quote-doc .header-cols { flex-direction: column !important; gap: 4px !important; font-size: 10px !important; line-height: 1.5 !important; }
          .quote-doc .header-meta { text-align: left !important; font-size: 10px !important; }
          .quote-doc .body-inner { padding: 20px 14px !important; }
          .quote-doc .project-row { flex-direction: column !important; }
          .quote-doc .project-title { font-size: 14px !important; display: block !important; margin-top: 4px !important; }
          .quote-doc .project-details { font-size: 12px !important; line-height: 1.7 !important; }
          .quote-doc .table-wrap table { width: 100% !important; min-width: 0 !important; }
          .quote-doc .table-wrap th, .quote-doc .table-wrap td { padding: 6px 3px !important; font-size: 11px !important; }
          .quote-doc .table-wrap .th-qty, .quote-doc .table-wrap .td-qty { width: 44px !important; }
          .quote-doc .table-wrap .th-price, .quote-doc .table-wrap .td-price { width: auto !important; }
          .quote-doc .price-big { font-size: 16px !important; white-space: normal !important; }
          .quote-doc .terms-list li { font-size: 11px !important; line-height: 1.5 !important; margin-bottom: 4px !important; }
          .quote-doc .terms-title { font-size: 12px !important; }
          .quote-doc .extras-box { padding: 12px 14px !important; font-size: 11px !important; }
          .quote-doc .extras-box .section-label { font-size: 10px !important; }
          .quote-doc .logistics-box { padding: 12px 14px !important; font-size: 11px !important; }
          .quote-doc .nav-buttons button, .quote-doc .nav-buttons a { font-size: 12px !important; padding: 10px 14px !important; }
          .plano-wrap {
            display: flex;
            justify-content: center;
            align-items: center;
            padding: 35% 0 65% 0;
            overflow: visible;
          }
          .plano-wrap .plano-img {
            transform: rotate(90deg) !important;
            width: 140% !important;
            max-width: none !important;
          }
        }
      `}</style>

      {!adic && <CinematicScroll quote={quote} />}

      <motion.div
        initial={{ opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="quote-outer"
        style={{ maxWidth: 820, margin: "0 auto", padding: "20px 16px 40px" }}
      >

      <div className="no-print" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 8, marginBottom: 10, alignItems: "center", flexWrap: "wrap" }}>
          {!isShared && <button onClick={() => navigate("/")} style={{ background: P.card, border: `1px solid ${P.border}`, color: P.text, padding: "8px 12px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontFamily: font }}>Calculadora</button>}
          {!isShared && <button onClick={() => navigate("/cotizaciones")} style={{ background: P.card, border: `1px solid ${P.border}`, color: P.text, padding: "8px 12px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontFamily: font }}>Mis cotizaciones</button>}
          <div style={{ flex: 1 }} />
          {!isShared && (
            <button onClick={saveDraft} style={{ background: saved ? P.success : P.accent, border: "none", color: "#fff", padding: "8px 14px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontFamily: font, fontWeight: 600, transition: "background .2s", display: "flex", alignItems: "center", gap: 6 }}>
              {saved ? (
                <><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>Guardado</>
              ) : (
                <><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Guardar</>
              )}
            </button>
          )}
          <button onClick={() => window.print()} style={{ background: P.cardAlt, border: `1px solid ${P.border}`, color: P.text, padding: "8px 14px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontFamily: font, fontWeight: 600 }}>Imprimir</button>
        </div>

        <div style={{ background: P.card, padding: "10px 14px", borderRadius: 8, border: `1px solid ${P.border}`, fontSize: 13, fontFamily: font }}>
          <span style={{ color: P.textMuted }}>Cliente:</span> <strong>{quote.client.name}</strong>
          {quote.client.phone && <span style={{ color: P.textMuted, marginLeft: 12 }}>{quote.client.phone}</span>}
          <span style={{ color: P.textDim, marginLeft: 12, fontSize: 11 }}>N° {quote.quoteNumber || quote.id}</span>
        </div>
      </div>

      <AnimatePresence mode="wait">

      {/* ═══════════ PRESUPUESTO ═══════════ */}
      {section === "presupuesto" && (
      <motion.div
        key="presupuesto"
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 20 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      >
      <div className="quote-doc" style={{ background: "#fff", overflow: "hidden", boxShadow: "0 4px 24px rgba(0,0,0,.1)", fontFamily: font, color: "#1A1A1A" }}>

        {/* Green header */}
        <div className="green-header-inner" style={{ background: B.darkGreen, padding: "32px 40px 26px", color: "#fff", animation: "fadeUp .6s cubic-bezier(.16,1,.3,1) both" }}>
          <div className="brand-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <HomyNestLogo color="#fff" size={48} />
              <div className="brand-name" style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em" }}>HomyNest</div>
            </div>
            <div className="brand-web" style={{ fontSize: 22, fontWeight: 700 }}>www.homynest.cl</div>
          </div>
          <div style={{ height: 1, background: "rgba(255,255,255,0.2)", margin: "0 0 16px" }} />
          <div className="header-cols" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 20 }}>
            {adic ? (
              <div style={{ flex: "1 1 auto", fontSize: 13, lineHeight: 1.7 }}>
                <div><strong>Presupuesto de proyectos adicionales</strong></div>
                <div>Valores netos (+ IVA).</div>
              </div>
            ) : (
            <div style={{ flex: "1 1 auto", fontSize: 13, lineHeight: 1.7 }}>
              <div>Valor establecido <strong>"llave en mano"</strong></div>
              {editingHeader ? (
                <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 6, margin: "2px 0" }}>
                  de
                  <input
                    value={tempUf}
                    onChange={(e) => setTempUf(e.target.value.replace(/[^0-9.,]/g, ""))}
                    inputMode="decimal"
                    autoFocus
                    style={{ width: 64, padding: "3px 6px", fontSize: 13, fontWeight: 700, borderRadius: 6, border: "none", textAlign: "center", fontFamily: font }}
                  />
                  UF por metro cuadrado.
                </div>
              ) : (
                <div>de <strong>{fmtUf(ufM2De(quote))} UF</strong> por metro cuadrado.</div>
              )}
              <div>UF al día: {fmt(liveUf)}</div>
            </div>
            )}
            <div className="header-meta" style={{ flexShrink: 0, textAlign: "right", fontSize: 13, lineHeight: 1.8 }}>
              <div><strong>Fecha:</strong> {fmtDate(quote.createdAt)}</div>
              {editingHeader ? (
                <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
                  <strong>Validez:</strong>
                  <input
                    value={tempValidez}
                    onChange={(e) => setTempValidez(e.target.value)}
                    style={{ width: 100, padding: "3px 6px", fontSize: 13, borderRadius: 6, border: "none", fontFamily: font }}
                  />
                </div>
              ) : (
                <div><strong>Validez:</strong> {quote.validez}</div>
              )}
            </div>
          </div>
          {!isShared && (
            <div className="no-print" style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 10 }}>
              {editingHeader ? (
                <>
                  <button onClick={cancelHeader} style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.4)", color: "#fff", padding: "4px 12px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontFamily: font, fontWeight: 600 }}>Cancelar</button>
                  <button onClick={saveHeader} style={{ background: B.green, border: "none", color: "#1A1A1A", padding: "4px 12px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontFamily: font, fontWeight: 700 }}>Guardar</button>
                </>
              ) : (
                <button onClick={openHeaderEdit} style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.4)", color: "#fff", padding: "4px 12px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontFamily: font, fontWeight: 600 }}>Editar</button>
              )}
            </div>
          )}
        </div>

        {/* Body — identical to PDF */}
        <div className="body-inner" style={{ padding: "48px 44px" }}>

          {formProyecto && (
            <div className="no-print" style={{ background: P.card, border: `2px solid ${P.accent}`, borderRadius: 10, padding: "16px 18px", marginBottom: 24, fontFamily: font }}>
              <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", color: P.accent, marginBottom: 12 }}>EDITAR PRESUPUESTO</div>
              {[
                ["titulo", "Proyecto (título)"],
                ["cliente", "Cliente"],
                ["ubicacion", "Ubicación (vacío = no se muestra)"],
                ["construccion", "Construcción"],
                ["arquitecto", "Arquitecto"],
                ...(adic ? [] : [["desc1", "Descripción — línea 1"], ["desc2", "Descripción — línea 2"]]),
              ].map(([k, label]) => (
                <label key={k} style={{ display: "block", marginBottom: 10 }}>
                  <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: P.textMuted, marginBottom: 3 }}>{label}</span>
                  <input
                    value={formProyecto[k]}
                    onChange={(e) => setFormProyecto({ ...formProyecto, [k]: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: 13, border: `1px solid ${P.border}`, borderRadius: 8, fontFamily: font, boxSizing: "border-box", background: P.inputBg, color: P.text }}
                  />
                </label>
              ))}
              <div style={{ display: "flex", gap: 10 }}>
                {[
                  ...(adic ? [] : [["cantidad", "Cantidad", 1], ["precioTabla", "Precio neto (tabla)", 2]]),
                  ["precioOferta", "Precio oferta (neto)", 2],
                ].map(([k, label, flex]) => (
                  <label key={k} style={{ display: "block", marginBottom: 10, flex }}>
                    <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: P.textMuted, marginBottom: 3 }}>{label}</span>
                    <input
                      value={formProyecto[k]}
                      inputMode={k === "cantidad" ? "text" : "numeric"}
                      onChange={(e) => setFormProyecto({ ...formProyecto, [k]: k === "cantidad" ? e.target.value : montoTexto(leerMonto(e.target.value)) })}
                      style={{ width: "100%", padding: "8px 10px", fontSize: 13, fontWeight: 700, border: `1px solid ${P.border}`, borderRadius: 8, fontFamily: font, boxSizing: "border-box", background: P.inputBg, color: P.text, textAlign: k === "cantidad" ? "center" : "right" }}
                    />
                  </label>
                ))}
              </div>
              <div style={{ fontSize: 11, color: P.textDim, marginBottom: 12, lineHeight: 1.5 }}>
                El precio oferta es el precio de la cotización: también cambia el contrato, la ganancia y el margen.
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button onClick={() => setFormProyecto(null)} style={{ background: "transparent", border: `1px solid ${P.border}`, color: P.textMuted, padding: "8px 14px", borderRadius: 8, cursor: "pointer", fontSize: 12, fontFamily: font, fontWeight: 700 }}>Cancelar</button>
                {quote.presupuestoEdit && Object.keys(quote.presupuestoEdit).length > 0 && (
                  <button onClick={restaurarProyecto} style={{ background: "transparent", border: `1px solid ${P.warn}`, color: P.warn, padding: "8px 14px", borderRadius: 8, cursor: "pointer", fontSize: 12, fontFamily: font, fontWeight: 700 }}>Restaurar textos calculados</button>
                )}
                <div style={{ flex: 1 }} />
                <button onClick={saveProyectoEdit} style={{ background: P.success, border: "none", color: "#fff", padding: "8px 18px", borderRadius: 8, cursor: "pointer", fontSize: 12, fontFamily: font, fontWeight: 700 }}>Guardar</button>
              </div>
            </div>
          )}

          {/* PROYECTO */}
          <div className="reveal" style={{ marginBottom: 0, position: "relative" }}>
            {!isShared && !formProyecto && (
              <button className="no-print" onClick={openProyectoEdit} style={{ position: "absolute", top: -6, right: 0, background: "transparent", border: `1px solid ${B.border}`, color: B.gray, padding: "4px 12px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontFamily: font, fontWeight: 600 }}>
                Editar
              </button>
            )}
            <div className="project-row" style={{ marginBottom: 14, paddingRight: isShared ? 0 : 70 }}>
              <span style={{ fontSize: 12, letterSpacing: "0.1em", fontWeight: 800 }}>PROYECTO: &nbsp;&nbsp;</span>
              <span className="project-title" style={{ fontSize: "clamp(14px, 4vw, 21px)", fontWeight: 900, letterSpacing: "-0.01em", wordBreak: "break-word" }}>{tx.titulo}</span>
            </div>
            <div className="project-details" style={{ fontSize: 14, color: "#444", lineHeight: 1.9 }}>
              <div><strong>Cliente:</strong> {quote.client.name}</div>
              {tx.ubicacion && <div><strong>Ubicación:</strong> {tx.ubicacion}</div>}
              <div><strong>Construcción:</strong> {tx.construccion}</div>
              <div><strong>Arquitecto:</strong> {tx.arquitecto}</div>
            </div>
          </div>

          {/* Horizontal line */}
          <div style={{ height: 1, background: "#1A1A1A", margin: "20px 0 24px" }} />

          {/* Table */}
          <div className="reveal table-wrap">
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid #1A1A1A" }}>
                  <th style={{ textAlign: "left", padding: "10px 8px", fontSize: 11, letterSpacing: "0.1em", fontWeight: 800 }}>DESCRIPCIÓN</th>
                  <th className="th-qty" style={{ textAlign: "center", padding: "10px 8px", fontSize: 11, letterSpacing: "0.1em", fontWeight: 800, width: 100 }}>CANTIDAD</th>
                  <th className="th-price" style={{ textAlign: "right", padding: "10px 8px", fontSize: 11, letterSpacing: "0.1em", fontWeight: 800, width: 140 }}>PRECIO NETO</th>
                </tr>
              </thead>
              <tbody>
                {adic ? (quote.partidas || []).map((pa, i) => (
                  <tr key={i} style={{ borderBottom: `1px solid ${B.border}` }}>
                    <td style={{ padding: "12px 8px", fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>{pa.nombre}</td>
                    <td className="td-qty" style={{ padding: "12px 8px", textAlign: "center", fontSize: 14 }}>{`${String(pa.cantidad).replace(".", ",")} ${pa.unidad || ""}`.trim()}</td>
                    <td className="td-price" style={{ padding: "12px 8px", textAlign: "right", fontSize: 14, whiteSpace: "nowrap" }}>{fmt(Math.round((pa.cantidad || 0) * (pa.precioUnit || 0)))}</td>
                  </tr>
                )) : (
                <tr>
                  <td style={{ padding: "16px 8px", fontSize: 14, lineHeight: 1.6 }}>
                    <span dangerouslySetInnerHTML={{ __html: descHTML(tx.desc1) }} /><br />
                    {tx.desc2}
                  </td>
                  <td className="td-qty" style={{ padding: "16px 8px", textAlign: "center", fontSize: 14 }}>{tx.cantidad}</td>
                  <td className="td-price" style={{ padding: "16px 8px", textAlign: "right", fontSize: 14, whiteSpace: "nowrap" }}>{fmt(tx.precioTabla)}</td>
                </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Green gradient line + PRECIO OFERTA */}
          <div className="reveal" style={{ textAlign: "center", margin: "40px 0" }}>
            <div style={{ height: 3, background: `linear-gradient(90deg, ${B.darkGreen} 0%, ${B.green} 50%, ${B.darkGreen} 100%)`, marginBottom: 36 }} />
            <div className="price-big" style={{ fontSize: 28, fontWeight: 900, letterSpacing: "0.02em", whiteSpace: "nowrap" }}>
              PRECIO OFERTA :&nbsp;&nbsp; {fmt(t.precio)} <span style={{ fontSize: 15, fontWeight: 700, verticalAlign: "baseline" }}>NETO</span>
            </div>
          </div>

          {/* Horizontal line before terms */}
          <div style={{ height: 1, background: "#ccc", marginBottom: 24 }} />

          {/* Terms */}
          <div className="reveal" style={{ marginBottom: 24 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div className="terms-title" style={{ fontSize: 14, fontWeight: 800, letterSpacing: "0.04em", textDecoration: "underline" }}>TÉRMINOS Y CONDICIONES</div>
              {!editingTerms && !isShared && (
                <button onClick={() => setEditingTerms(true)} className="no-print" style={{ background: "transparent", border: `1px solid ${B.border}`, color: B.gray, padding: "4px 12px", borderRadius: 6, cursor: "pointer", fontSize: 11, fontFamily: font, fontWeight: 600 }}>Editar</button>
              )}
            </div>
            {editingTerms ? (
              <div>
                {tempTerms.map((term, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "flex-start" }}>
                    <span style={{ color: B.gray, marginTop: 8, flexShrink: 0 }}>•</span>
                    <textarea value={term} onChange={(e) => { const updated = [...tempTerms]; updated[i] = e.target.value; setTempTerms(updated); }} rows={2} style={{ flex: 1, border: `1px solid ${B.border}`, borderRadius: 6, padding: "6px 10px", fontSize: 12, fontFamily: font, color: "#1A1A1A", outline: "none", resize: "vertical", boxSizing: "border-box" }} />
                    <button onClick={() => setTempTerms(tempTerms.filter((_, idx) => idx !== i))} style={{ background: "transparent", border: `1px solid ${B.border}`, color: B.gray, padding: "6px 10px", borderRadius: 6, cursor: "pointer", fontSize: 14, flexShrink: 0 }}>×</button>
                  </div>
                ))}
                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  <button onClick={() => setTempTerms([...tempTerms, ""])} style={{ background: "transparent", border: `1px dashed ${B.darkGreen}`, color: B.darkGreen, padding: "6px 12px", borderRadius: 6, cursor: "pointer", fontSize: 12, fontFamily: font, fontWeight: 600 }}>+ Agregar término</button>
                  <div style={{ flex: 1 }} />
                  <button onClick={cancelTerms} style={{ background: "transparent", border: `1px solid ${B.border}`, color: B.gray, padding: "6px 14px", borderRadius: 6, cursor: "pointer", fontSize: 12, fontFamily: font }}>Cancelar</button>
                  <button onClick={saveTerms} style={{ background: B.darkGreen, color: "#fff", border: "none", padding: "6px 14px", borderRadius: 6, cursor: "pointer", fontSize: 12, fontFamily: font, fontWeight: 700 }}>Guardar</button>
                </div>
              </div>
            ) : (
              <ul className="terms-list" style={{ margin: 0, paddingLeft: 22, listStyleType: "disc" }}>
                {quote.terms.map((term, i) => <li key={i} style={{ fontSize: 13, lineHeight: 1.7, marginBottom: 6 }}>{term}</li>)}
              </ul>
            )}
          </div>

          {/* Extras (if any) */}
          {(quote.extras && Object.keys(quote.extras).length > 0) || (quote.customExtras && quote.customExtras.length > 0) ? (
            <div className="reveal extras-box" style={{ marginBottom: 32, padding: "16px 18px", border: "1.5px dashed #FBBF24", borderRadius: 10, background: B.cream }}>
              <div className="section-label" style={{ fontSize: 11, letterSpacing: "0.14em", color: B.darkGreen, fontWeight: 800, marginBottom: 12, textTransform: "uppercase" }}>Adicionales proyecto (cotización aparte)</div>
              {quote.extras && Object.entries(quote.extras).map(([eid, v]) => {
                const def = EXTRAS.find((e) => e.id === eid);
                return def ? (
                  <div key={eid} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "7px 0", borderBottom: `1px dashed ${B.border}`, fontSize: 13 }}>
                    <span>{def.label} — {v.qty} {def.unit}</span>
                    <span style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{fmt(v.qty * v.price)} + IVA</span>
                  </div>
                ) : null;
              })}
              {quote.customExtras && quote.customExtras.map((ce, i) => (
                <div key={`ce-${i}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "7px 0", borderBottom: `1px dashed ${B.border}`, fontSize: 13 }}>
                  <span>{ce.name}</span>
                  <span style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{fmt(ce.value)} + IVA</span>
                </div>
              ))}
              {(() => {
                const extTotal = Object.entries(quote.extras || {}).reduce((s, [, v]) => s + v.qty * v.price, 0) + (quote.customExtras || []).reduce((s, ce) => s + (ce.value || 0), 0);
                return <div style={{ borderTop: `1px solid ${B.border}`, marginTop: 12, paddingTop: 10, display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 14 }}><span>Total adicionales proyecto</span><span>{fmt(extTotal)} + IVA</span></div>;
              })()}
              <div style={{ fontSize: 11, color: B.gray, marginTop: 10, fontStyle: "italic" }}>* Estos ítems se cotizan por separado del presupuesto principal.</div>
            </div>
          ) : null}

          {/* Logistics (if any) */}
          {quote.comuna && !adic && (
            <div className="reveal logistics-box" style={{ marginBottom: 32, padding: "16px 18px", border: `1.5px dashed ${B.darkGreen}`, borderRadius: 10, background: B.cream }}>
              <div className="section-label" style={{ fontSize: 11, letterSpacing: "0.14em", color: B.darkGreen, fontWeight: 800, marginBottom: 10, textTransform: "uppercase" }}>Logística — {quote.comuna.nombre}, {quote.comuna.region}</div>
              <div style={{ fontSize: 13, lineHeight: 1.7 }}>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}><span>Distancia</span><span>{fmtNum(quote.comuna.km)} km</span></div>
                {esZonaIncluida(quote.comuna) ? (
                  <>
                    <div style={{ height: 1, background: B.border, margin: "8px 0" }} />
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, padding: "4px 0" }}><span>Transporte e izaje</span><span style={{ color: "#16A34A" }}>Incluido</span></div>
                  </>
                ) : (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}><span>Transporte</span><span>{fmt(quote.comuna.transporte)}</span></div>
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}><span>Izaje</span><span>{fmt(quote.comuna.izaje)}</span></div>
                    <div style={{ height: 1, background: B.border, margin: "8px 0" }} />
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, padding: "4px 0" }}><span>Total logística</span><span>{fmt(t.totalLog)}</span></div>
                  </>
                )}
              </div>
              <div style={{ fontSize: 11, color: B.gray, marginTop: 10, fontStyle: "italic" }}>
                {esZonaIncluida(quote.comuna)
                  ? "* Envío e instalación incluida para las regiones de la Araucanía y Los Ríos."
                  : "* Valor de logística cotizado aparte, no incluido en el precio oferta."}
              </div>
            </div>
          )}

          {/* Notes (if any) */}
          {quote.client.notes && (
            <div className="reveal" style={{ marginBottom: 24, padding: "14px 16px", background: B.cream, borderRadius: 8, borderLeft: `4px solid ${B.darkGreen}` }}>
              <div style={{ fontSize: 11, letterSpacing: "0.14em", color: B.gray, fontWeight: 700, marginBottom: 6, textTransform: "uppercase" }}>Notas del proyecto</div>
              <div style={{ fontSize: 13, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{quote.client.notes}</div>
            </div>
          )}

          {/* Links: EETT, Plano, Galería, Contrato */}
          <div className="reveal" style={{ display: adic ? "none" : "flex", flexDirection: "column", gap: 10, marginTop: 32, marginBottom: 8, alignItems: "center" }}>
            <button
              onClick={() => { setSection("eett"); window.scrollTo({ top: document.querySelector(".quote-doc")?.offsetTop - 20, behavior: "smooth" }); }}
              style={{
                display: "inline-flex", alignItems: "center", gap: 10, width: "100%", justifyContent: "center",
                background: B.darkGreen, color: "#fff", border: "none",
                padding: "14px 28px", borderRadius: 8, fontSize: 14, fontWeight: 700,
                fontFamily: font, letterSpacing: "0.02em", boxSizing: "border-box",
                boxShadow: "0 2px 8px rgba(42,74,71,.25)", cursor: "pointer", transition: "opacity .15s",
              }}
              onMouseEnter={(e) => e.currentTarget.style.opacity = "0.85"}
              onMouseLeave={(e) => e.currentTarget.style.opacity = "1"}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
              Ver Especificaciones Técnicas
            </button>
            <div style={{ display: "flex", gap: 10, width: "100%" }}>
              <button
                onClick={() => { setSection("plano"); window.scrollTo({ top: document.querySelector(".quote-doc")?.offsetTop - 20, behavior: "smooth" }); }}
                style={{
                  flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                  background: "transparent", color: B.darkGreen, border: `2px solid ${B.darkGreen}`,
                  padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700,
                  fontFamily: font, cursor: "pointer", transition: "all .15s",
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <line x1="3" y1="9" x2="21" y2="9" />
                  <line x1="9" y1="21" x2="9" y2="9" />
                </svg>
                Ver Plano
              </button>
              <button
                onClick={() => { setSection("galeria"); window.scrollTo({ top: document.querySelector(".quote-doc")?.offsetTop - 20, behavior: "smooth" }); }}
                style={{
                  flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                  background: "transparent", color: B.darkGreen, border: `2px solid ${B.darkGreen}`,
                  padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700,
                  fontFamily: font, cursor: "pointer", transition: "all .15s",
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
                Ver Galería
              </button>
            </div>
            {!isShared && (
              <button
                onClick={() => { setContractGenerated(false); setSection("contrato"); window.scrollTo({ top: document.querySelector(".quote-doc")?.offsetTop - 20, behavior: "smooth" }); }}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 10, width: "100%", justifyContent: "center",
                  background: "#A67C52", color: "#fff", border: "none",
                  padding: "14px 28px", borderRadius: 8, fontSize: 14, fontWeight: 700,
                  fontFamily: font, letterSpacing: "0.02em", boxSizing: "border-box",
                  boxShadow: "0 2px 8px rgba(166,124,82,.25)", cursor: "pointer", transition: "opacity .15s",
                }}
                onMouseEnter={(e) => e.currentTarget.style.opacity = "0.85"}
                onMouseLeave={(e) => e.currentTarget.style.opacity = "1"}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                </svg>
                Generar Contrato
              </button>
            )}
            {isShared && quote.contratoVisible && (
              <button
                onClick={() => { setContractGenerated(true); setSection("contrato"); window.scrollTo({ top: document.querySelector(".quote-doc")?.offsetTop - 20, behavior: "smooth" }); }}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 10, width: "100%", justifyContent: "center",
                  background: "#A67C52", color: "#fff", border: "none",
                  padding: "14px 28px", borderRadius: 8, fontSize: 14, fontWeight: 700,
                  fontFamily: font, letterSpacing: "0.02em", boxSizing: "border-box",
                  boxShadow: "0 2px 8px rgba(166,124,82,.25)", cursor: "pointer",
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                </svg>
                Ver Contrato
              </button>
            )}
          </div>
        </div>
      </div>
      </motion.div>
      )}

      {/* ═══════════ EETT ═══════════ */}
      {section === "eett" && (
        <motion.div
          key="eett"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 20 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          style={{ background: P.card, borderRadius: 12, padding: "24px", boxShadow: P.shadowMd, border: `1px solid ${P.border}` }}
        >
          <div style={{ fontSize: 11, letterSpacing: "0.14em", color: B.darkGreen, fontWeight: 800, marginBottom: 16, textTransform: "uppercase", textAlign: "center" }}>
            Especificaciones Técnicas — Módulos 2026
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {[1,2,3,4,5,6,7,8].map((n) => (
              <img
                key={n}
                src={`/docs/eett/page-${n}.jpg`}
                alt={`Especificaciones Técnicas — Lámina ${n}`}
                loading="lazy"
                style={{ width: "100%", height: "auto", borderRadius: 6, display: "block", border: `1px solid ${B.border}` }}
              />
            ))}
          </div>
          <div className="no-print" style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <a
              href="/docs/eett-modulos-2026.pdf"
              download
              style={{
                flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                background: "transparent", color: B.darkGreen, border: `2px solid ${B.darkGreen}`,
                padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700,
                fontFamily: font, textDecoration: "none",
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Descargar PDF
            </a>
            <button
              onClick={() => setSection("presupuesto")}
              style={{
                flex: 1, display: "flex", alignItems: "center", gap: 8, justifyContent: "center",
                background: B.darkGreen, color: "#fff", border: "none",
                padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700,
                fontFamily: font, cursor: "pointer",
              }}
            >
              ← Volver al Presupuesto
            </button>
          </div>
        </motion.div>
      )}

      {/* ═══════════ PLANO ═══════════ */}
      {section === "plano" && (
        <motion.div
          key="plano"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 20 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          style={{ background: P.card, borderRadius: 12, padding: "24px", boxShadow: P.shadowMd, border: `1px solid ${P.border}` }}
        >
          <div className="plano-wrap">
            <img
              className="plano-img"
              src={quote.customPlano || "/fotos/plano.jpg"}
              alt={`Plano ${quote.modelName || quote.mt2 + " m²"}`}
              style={{ width: "100%", height: "auto", borderRadius: 8, display: "block" }}
            />
          </div>
          {!isShared && (
            <div className="no-print" style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <label style={{
                flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                background: "transparent", color: B.darkGreen, border: `1px dashed ${B.darkGreen}`,
                padding: "8px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600,
                fontFamily: font, cursor: "pointer",
              }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                {quote.customPlano ? "Cambiar plano" : "Subir plano"}
                <input type="file" accept="image/*" onChange={uploadPlano} style={{ display: "none" }} />
              </label>
              {quote.customPlano && (
                <button onClick={removePlano} style={{
                  background: "transparent", color: "#c00", border: "1px solid #c00",
                  padding: "8px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600,
                  fontFamily: font, cursor: "pointer",
                }}>Restaurar original</button>
              )}
            </div>
          )}
          <button
            className="no-print"
            onClick={() => setSection("presupuesto")}
            style={{
              marginTop: 12, display: "flex", alignItems: "center", gap: 8, justifyContent: "center",
              width: "100%", background: B.darkGreen, color: "#fff", border: "none",
              padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700,
              fontFamily: font, cursor: "pointer",
            }}
          >
            ← Volver al Presupuesto
          </button>
        </motion.div>
      )}

      {/* ═══════════ GALERÍA ═══════════ */}
      {section === "galeria" && (
        <motion.div
          key="galeria"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 20 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          style={{ background: P.card, borderRadius: 12, padding: "32px 24px", boxShadow: P.shadowMd, border: `1px solid ${P.border}` }}
        >
          <GaleriaSection quote={quote} />
          {quote.customGaleria?.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <div style={{ fontSize: 11, letterSpacing: "0.14em", color: P.textMuted, textTransform: "uppercase", marginBottom: 10, textAlign: "center" }}>
                Imágenes del proyecto
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {quote.customGaleria.map((photo, i) => (
                  <div key={i} style={{ position: "relative" }}>
                    <img src={photo.src} alt={photo.caption} style={{ width: "100%", borderRadius: 8, display: "block" }} />
                    {!isShared && (
                      <button className="no-print" onClick={() => removeGaleriaPhoto(i)} style={{
                        position: "absolute", top: 8, right: 8, background: "rgba(0,0,0,0.6)", color: "#fff",
                        border: "none", borderRadius: "50%", width: 28, height: 28, cursor: "pointer", fontSize: 14, fontWeight: 700,
                      }}>×</button>
                    )}
                    <div style={{ fontSize: 11, color: P.textMuted, textAlign: "center", marginTop: 4 }}>{photo.caption}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {!isShared && (
            <label className="no-print" style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 16,
              background: "transparent", color: B.darkGreen, border: `1px dashed ${B.darkGreen}`,
              padding: "10px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600,
              fontFamily: font, cursor: "pointer",
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              Agregar imagen referencial
              <input type="file" accept="image/*" onChange={uploadGaleriaPhoto} style={{ display: "none" }} />
            </label>
          )}
          <button
            className="no-print"
            onClick={() => setSection("presupuesto")}
            style={{
              marginTop: 16, display: "flex", alignItems: "center", gap: 8, justifyContent: "center",
              width: "100%", background: B.darkGreen, color: "#fff", border: "none",
              padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700,
              fontFamily: font, cursor: "pointer",
            }}
          >
            ← Volver al Presupuesto
          </button>
        </motion.div>
      )}

      {/* ═══════════ CONTRATO ═══════════ */}
      {section === "contrato" && (
        <motion.div
          key="contrato"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 20 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          {!contractGenerated && !isShared ? (
            <div style={{ background: P.card, borderRadius: 12, padding: "28px 24px", boxShadow: P.shadowMd, border: `1px solid ${P.border}` }}>
              <div style={{ fontSize: 11, letterSpacing: "0.14em", color: B.darkGreen, fontWeight: 800, marginBottom: 20, textTransform: "uppercase", textAlign: "center" }}>
                Datos del Cliente para Contrato
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: P.text, marginBottom: 4, display: "block" }}>Nombre completo</label>
                  <div style={{ background: P.cardAlt, border: `1px solid ${P.border}`, borderRadius: 8, padding: "10px 14px", fontSize: 14, color: P.text }}>{quote.client.name}</div>
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: P.text, marginBottom: 4, display: "block" }}>RUT</label>
                  <input
                    type="text"
                    placeholder="Ej: 12.345.678-9"
                    value={contractData.rut}
                    onChange={(e) => {
                      let v = e.target.value.replace(/[^0-9kK.-]/g, "");
                      setContractData({ ...contractData, rut: v });
                    }}
                    style={{ width: "100%", border: `1px solid ${P.border}`, borderRadius: 8, padding: "10px 14px", fontSize: 14, fontFamily: font, color: P.text, background: P.inputBg, outline: "none", boxSizing: "border-box" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: P.text, marginBottom: 4, display: "block" }}>Dirección (domicilio)</label>
                  <input
                    type="text"
                    placeholder="Ej: Calle Los Robles 123, Depto 4"
                    value={contractData.direccion}
                    onChange={(e) => setContractData({ ...contractData, direccion: e.target.value })}
                    style={{ width: "100%", border: `1px solid ${P.border}`, borderRadius: 8, padding: "10px 14px", fontSize: 14, fontFamily: font, color: P.text, background: P.inputBg, outline: "none", boxSizing: "border-box" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: P.text, marginBottom: 4, display: "block" }}>Ciudad / Comuna</label>
                  <input
                    type="text"
                    placeholder="Ej: Pucón"
                    value={contractData.ciudad}
                    onChange={(e) => setContractData({ ...contractData, ciudad: e.target.value })}
                    style={{ width: "100%", border: `1px solid ${P.border}`, borderRadius: 8, padding: "10px 14px", fontSize: 14, fontFamily: font, color: P.text, background: P.inputBg, outline: "none", boxSizing: "border-box" }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: P.text, marginBottom: 4, display: "block" }}>Fecha del contrato</label>
                  <input
                    type="date"
                    value={contractData.fechaContrato}
                    onChange={(e) => setContractData({ ...contractData, fechaContrato: e.target.value })}
                    style={{ width: "100%", border: `1px solid ${P.border}`, borderRadius: 8, padding: "10px 14px", fontSize: 14, fontFamily: font, color: P.text, background: P.inputBg, outline: "none", boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div style={{ marginTop: 14 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: P.text, marginBottom: 4, display: "block" }}>Notas adicionales (opcional)</label>
                <textarea
                  placeholder="Agregar una nota al final del contrato..."
                  value={contractData.notas}
                  onChange={(e) => setContractData({ ...contractData, notas: e.target.value })}
                  rows={3}
                  style={{ width: "100%", border: `1px solid ${P.border}`, borderRadius: 8, padding: "10px 14px", fontSize: 14, fontFamily: font, color: P.text, background: P.inputBg, outline: "none", boxSizing: "border-box", resize: "vertical" }}
                />
              </div>

              <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
                <button
                  onClick={() => setSection("presupuesto")}
                  style={{ flex: 1, background: "transparent", color: B.darkGreen, border: `2px solid ${B.darkGreen}`, padding: "12px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: font, cursor: "pointer" }}
                >
                  ← Volver
                </button>
                <button
                  onClick={() => {
                    if (!contractData.rut || !contractData.direccion) {
                      alert("Por favor completa el RUT y la dirección del cliente.");
                      return;
                    }
                    setContractGenerated(true);
                  }}
                  style={{ flex: 2, background: B.darkGreen, color: "#fff", border: "none", padding: "12px 16px", borderRadius: 8, fontSize: 14, fontWeight: 700, fontFamily: font, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  Generar Contrato
                </button>
              </div>
            </div>
          ) : (
            <ContractDocument
              quote={quote}
              contractData={contractData}
              liveUf={liveUf}
              onBack={() => { setContractGenerated(false); setSection("presupuesto"); }}
              onEdit={() => setContractGenerated(false)}
              shareFullEmail={shareFullEmail}
              sendingFullEmail={sendingFullEmail}
              puedeEditar={!isShared}
              onGuardarEditado={(html) => { const ahora = Date.now(); saveEdits({ contratoEditado: { html, fecha: ahora }, updatedAt: ahora }, false); }}
              onRestaurar={() => saveEdits({ contratoEditado: null })}
            />
          )}
        </motion.div>
      )}

      </AnimatePresence>

      {/* ═══════════ ACCIONES (al final) ═══════════ */}
      {!isShared && (
      <div className="no-print" style={{ marginTop: 32, display: "flex", flexDirection: "column", gap: 8 }}>
        {adic && (
          <button
            onClick={agregarAdicionalAProyecto}
            style={{
              width: "100%", background: B.darkGreen, border: "none", color: "#fff", padding: "12px 16px", borderRadius: 10,
              cursor: "pointer", fontSize: 14, fontFamily: font, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
            Agregar a proyectos cerrados
          </button>
        )}
        {!adic && <button
          onClick={sendToProjects}
          disabled={sendingProject}
          style={{
            width: "100%", background: contratoCompleto ? B.darkGreen : P.cardAlt, border: contratoCompleto ? "none" : `1px dashed ${P.border}`,
            color: contratoCompleto ? "#fff" : P.textMuted, padding: "12px 16px", borderRadius: 10,
            cursor: sendingProject ? "wait" : "pointer", fontSize: 14, fontFamily: font, fontWeight: 700,
            opacity: sendingProject ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          </svg>
          {sendingProject
            ? "Enviando a Proyectos..."
            : quote.projectSyncedAt
              ? (quote.updatedAt || 0) > quote.projectSyncedAt ? "Actualizar en Proyectos (nueva versión)" : "Ver en Proyectos"
              : contratoCompleto ? "Enviar a Proyectos" : "Enviar a Proyectos (falta completar contrato)"}
        </button>}
        {quote.status === "listo" && !adic && (
          <button
            onClick={exportToSheets}
            disabled={exporting}
            style={{
              width: "100%", background: exported ? "#2A7B4B" : "#0F9D58", border: "none", color: "#fff",
              padding: "12px 16px", borderRadius: 10, cursor: exporting ? "wait" : "pointer",
              fontSize: 14, fontFamily: font, fontWeight: 700, opacity: exporting ? 0.7 : 1,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 8, transition: "all .2s",
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {exported
                ? <polyline points="20 6 9 17 4 12" />
                : <><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></>
              }
            </svg>
            {exporting ? "Exportando..." : exported ? "Exportado a Google Sheets" : "Exportar resumen a Sheets"}
          </button>
        )}
        <button onClick={shareWA} style={{ width: "100%", background: "#25D366", border: "none", color: "#fff", padding: "12px 16px", borderRadius: 10, cursor: "pointer", fontSize: 14, fontFamily: font, fontWeight: 700 }}>
          Enviar por WhatsApp{quote.client.phone ? ` — ${quote.client.phone}` : ""}
        </button>

        {(() => {
          // En la pantalla del contrato, el mail lleva presupuesto + contrato.
          const conContrato = section === "contrato" && contractGenerated;
          const enviando = conContrato ? sendingFullEmail : sendingEmail;
          const texto = conContrato ? "Enviar presupuesto y contrato por Email" : "Enviar presupuesto por Email";
          return (
            <button onClick={conContrato ? shareFullEmail : shareEmail} disabled={enviando} style={{ width: "100%", background: "#4A90D9", border: "none", color: "#fff", padding: "12px 16px", borderRadius: 10, cursor: enviando ? "wait" : "pointer", fontSize: 14, fontFamily: font, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: enviando ? 0.7 : 1, transition: "opacity .2s" }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
              {enviando ? "Creando borrador en Gmail..." : `${texto}${quote.client.email ? ` — ${quote.client.email}` : ""}`}
            </button>
          );
        })()}

        <button onClick={shareNative} style={{ width: "100%", background: P.accent, color: "#FFFFFF", border: "none", padding: "12px 16px", borderRadius: 10, cursor: "pointer", fontSize: 14, fontFamily: font, fontWeight: 700, transition: "all .15s", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
          </svg>
          Compartir presupuesto
        </button>

        <button onClick={copyLink} style={{ width: "100%", background: copied ? P.accent : "transparent", color: copied ? "#FFFFFF" : P.textMuted, border: "none", padding: "8px 16px", borderRadius: 8, cursor: "pointer", fontSize: 12, fontFamily: font, fontWeight: 600, transition: "all .15s", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {copied
              ? <polyline points="20 6 9 17 4 12" />
              : <><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>
            }
          </svg>
          {copied ? "Link copiado" : "Copiar link"}
        </button>
      </div>
      )}

      </motion.div>
    </>
  );
}
