import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { P, font, fontHeading, genId } from "../data/constants";
import { Line, Section, Divider } from "../components/ui";
import ProjectsKeyGate from "../components/ProjectsKeyGate";
import DocFrame, { serializarDocumento } from "../components/DocFrame";
import { versionImprimible, imprimirHTML } from "../lib/imprimible";
import { projectsApi, projectsKey, AuthError, STATUS, totalAdicionales, totalLogistica } from "../lib/projects";
import { buildProjectDocs, buildDatosProyecto, conDatosProyecto, buildCostos } from "./QuoteView";
import { useUf } from "../lib/uf";

const btn = (bg, color, border = "none") => ({
  background: bg, color, border, padding: "8px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, fontFamily: font, cursor: "pointer",
});

const hoy = () => new Date().toISOString().slice(0, 10);
const fechaHora = (ts) => new Date(ts).toLocaleString("es-CL", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function descargar(html, nombre) {
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function abrirEnPestana(html) {
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Los documentos se regeneran si fueron creados con una versión anterior del generador (sin separar o sin todos los adicionales).
const DOCS_VERSION = 2;

export default function ProjectView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { uf: liveUf } = useUf();
  const [p, setP] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [needKey, setNeedKey] = useState(false);
  const [saveState, setSaveState] = useState("saved");
  const [editando, setEditando] = useState(false);
  const [contratoKey, setContratoKey] = useState(0);
  const [verIdx, setVerIdx] = useState(0);
  const dirty = useRef(false);
  const pRef = useRef(null);
  const presFrame = useRef(null);
  const contFrame = useRef(null);
  pRef.current = p;

  const load = async () => {
    setLoading(true);
    try {
      let data = await projectsApi.get(id);
      if (!data) setNotFound(true);
      else {
        const ult = data.documentos?.[0];
        if (data.quoteSnapshot && (!ult || (ult.docsVersion || 1) < DOCS_VERSION)) {
          const docs = buildProjectDocs(data.quoteSnapshot, data.quoteSnapshot.contractData || {}, liveUf);
          const rest = (data.documentos || []).slice(ult ? 1 : 0);
          const { pagos, fabricacion, ...sinEtapasSiguientes } = data;
          data = {
            ...sinEtapasSiguientes,
            documentos: [{ id: ult?.id || genId(), fecha: ult?.fecha || Date.now(), nombre: `N° ${data.quoteNumber}`, docsVersion: DOCS_VERSION, ...docs }, ...rest],
          };
          dirty.current = true;
        }
        setP(data);
      }
      setNeedKey(false);
    } catch (e) {
      if (e instanceof AuthError) setNeedKey(true);
      else setSaveState("error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  useEffect(() => {
    if (!p || !dirty.current) return;
    setSaveState("pending");
    const t = setTimeout(async () => {
      dirty.current = false;
      setSaveState("saving");
      try {
        await projectsApi.save(pRef.current);
        if (!dirty.current) setSaveState("saved");
      } catch (e) {
        dirty.current = true;
        setSaveState(e instanceof AuthError ? "auth" : "error");
      }
    }, 600);
    return () => clearTimeout(t);
  }, [p]);

  useEffect(() => {
    const warn = (e) => { if (dirty.current || editando) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editando]);

  useEffect(() => () => {
    if (dirty.current && pRef.current) projectsApi.save(pRef.current).catch(() => {});
  }, []);

  if (needKey) return <ProjectsKeyGate onReady={load} error={!loading && projectsKey.get() ? "Clave incorrecta." : ""} />;
  if (loading) return <div style={{ textAlign: "center", color: P.textDim, padding: 40, fontFamily: font }}>Cargando proyecto...</div>;
  if (notFound || !p) {
    return (
      <div style={{ textAlign: "center", padding: 40, fontFamily: font }}>
        <div style={{ color: P.warn, marginBottom: 16 }}>{notFound ? "No se encontró este proyecto" : "No se pudo cargar el proyecto"}</div>
        <button onClick={() => navigate("/proyectos")} style={{ background: P.card, border: `1px solid ${P.border}`, color: P.text, padding: "10px 16px", borderRadius: 8, cursor: "pointer", fontFamily: font }}>Volver a Proyectos</button>
      </div>
    );
  }

  const change = (fn) => { dirty.current = true; setP((prev) => fn(prev)); };

  const documentos = p.documentos || [];
  const doc = documentos[verIdx] || documentos[0];
  const esUltima = doc === documentos[0];
  // Solo la última versión tiene contrato editable; las anteriores se muestran tal como se enviaron.
  const contratoHtml = (esUltima && p.contratoEditado?.html) || doc?.contratoHtml || "";
  const verVersion = (i) => { setVerIdx(i); setEditando(false); setContratoKey((k) => k + 1); };
  const safe = (p.cliente?.nombre || "cliente").replace(/[^\w\s]/g, "").replace(/\s+/g, "-").toLowerCase();
  const precio = p.contrato?.precioNeto || 0;
  const tAdic = totalAdicionales(p);
  const tLog = totalLogistica(p);
  const datosProyecto = () => buildDatosProyecto(p.quoteSnapshot || {}, p.quoteSnapshot?.contractData, doc?.presupuestoHtml, contratoHtml);

  const guardarContrato = () => {
    const html = serializarDocumento(contFrame.current);
    change((prev) => ({ ...prev, contratoEditado: { html, fecha: Date.now() }, contratoNuevoPendiente: false }));
    setEditando(false);
  };
  const cancelarEdicion = () => { setEditando(false); setContratoKey((k) => k + 1); };
  const restaurarOriginal = () => {
    if (!confirm("¿Volver al contrato original enviado al cliente? Se pierden los cambios hechos aquí.")) return;
    change((prev) => ({ ...prev, contratoEditado: null, contratoNuevoPendiente: false }));
    setContratoKey((k) => k + 1);
  };

  const eliminar = async () => {
    if (!confirm(`¿Eliminar el proyecto de ${p.cliente?.nombre || "este cliente"}? Esta acción no se puede deshacer.`)) return;
    dirty.current = false;
    try {
      await projectsApi.remove(p.id);
      navigate("/proyectos");
    } catch (e) {
      alert("No se pudo eliminar: " + e.message);
    }
  };

  const saveLabel = {
    pending: "Cambios sin guardar…", saving: "Guardando…", saved: "Guardado en la nube",
    error: "Error al guardar — reintentando al editar", auth: "Clave inválida — no se guardó",
  }[saveState];

  return (
    <div>
      {/* Encabezado */}
      <div style={{ marginBottom: 14 }}>
        <button onClick={() => navigate("/proyectos")} style={{ background: "transparent", border: "none", color: P.accent, fontFamily: font, fontSize: 13, fontWeight: 600, cursor: "pointer", padding: 0, marginBottom: 8 }}>
          ← Proyectos
        </button>
        <h2 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 700, color: P.text, fontFamily: fontHeading }}>{p.cliente?.nombre || "Sin nombre"}</h2>
        <div style={{ fontSize: 12, color: P.textDim, fontFamily: font }}>
          {p.quoteNumber ? `Cotización N° ${p.quoteNumber} · ` : ""}{p.presupuesto?.modelo}
        </div>
        <div style={{ fontSize: 11, fontFamily: font, marginTop: 6, color: saveState === "saved" ? P.success : saveState === "error" || saveState === "auth" ? P.warn : P.textDim }}>
          {saveLabel}
        </div>
      </div>

      {p.contratoNuevoPendiente && (
        <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 12, padding: "14px 16px", marginBottom: 16, fontFamily: font }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#92400E", marginBottom: 4 }}>Llegó una versión nueva del contrato ({doc ? fechaHora(doc.fecha) : ""})</div>
          <div style={{ fontSize: 12, color: "#92400E", lineHeight: 1.5, marginBottom: 10 }}>
            Se mantiene tu contrato editado. El presupuesto ya muestra la versión nueva.
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => { change((prev) => ({ ...prev, contratoEditado: null, contratoNuevoPendiente: false })); setContratoKey((k) => k + 1); }} style={{ ...btn("#92400E", "#fff"), flex: 1 }}>
              Usar el contrato nuevo
            </button>
            <button onClick={() => change((prev) => ({ ...prev, contratoNuevoPendiente: false }))} style={{ ...btn("transparent", "#92400E", "1px solid #FDE68A"), flex: 1 }}>
              Mantener el editado
            </button>
          </div>
        </div>
      )}

      {/* Estado */}
      <Section title="Estado del proyecto">
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          {Object.entries(STATUS).map(([key, s]) => (
            <button
              key={key}
              onClick={() => change((prev) => ({ ...prev, status: key, cerradoEn: key === "cerrado" ? prev.cerradoEn || hoy() : prev.cerradoEn }))}
              style={{
                flex: 1, padding: "10px 8px", borderRadius: 8, fontFamily: fontHeading, fontSize: 13, fontWeight: 700, cursor: "pointer",
                background: p.status === key ? s.bg : "transparent", color: p.status === key ? s.text : P.textMuted,
                border: `1.5px solid ${p.status === key ? s.text : P.border}`,
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
        <Line label="Precio contrato (neto)" value={precio} />
        {tAdic > 0 && <Line label="Adicionales (aparte)" value={tAdic} />}
        {tLog > 0 && <Line label="Logística (aparte)" value={tLog} />}
        <Divider />
        <Line label="Total proyecto" value={precio + tAdic + tLog} bold />
      </Section>

      {documentos.length > 1 && (
        <Section title="Versiones">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {documentos.map((d, i) => {
              const activa = d === doc;
              return (
                <button
                  key={d.id || i}
                  onClick={() => verVersion(i)}
                  style={{
                    ...btn(activa ? "#2A4A47" : "transparent", activa ? "#fff" : P.text, `1px solid ${activa ? "#2A4A47" : P.border}`),
                    fontWeight: activa ? 700 : 600,
                  }}
                >
                  Versión {documentos.length - i}{i === 0 ? " (última)" : ""} · {d.nombre} · {new Date(d.fecha).toLocaleDateString("es-CL", { day: "2-digit", month: "short" })}
                </button>
              );
            })}
          </div>
          {!esUltima && (
            <div style={{ fontSize: 12, color: "#92400E", fontFamily: font, marginTop: 10 }}>
              Estás viendo una versión anterior, tal como se envió. Solo la última versión se puede editar.
            </div>
          )}
        </Section>
      )}

      {/* Presupuesto exacto */}
      <Section title="Presupuesto">
        {doc?.presupuestoHtml ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
              <div style={{ fontSize: 12, color: P.textMuted, fontFamily: font }}>Versión {documentos.length - documentos.indexOf(doc)} enviada el {fechaHora(doc.fecha)}</div>
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={() => abrirEnPestana(doc.presupuestoHtml)} style={btn(P.cardAlt, P.text, `1px solid ${P.border}`)}>Abrir</button>
                <button onClick={() => imprimirHTML(versionImprimible(doc.presupuestoHtml))} title="Sin fotos y con tonos suaves" style={btn(P.cardAlt, P.text, `1px solid ${P.border}`)}>Imprimir / PDF</button>
                <button onClick={() => descargar(conDatosProyecto(versionImprimible(doc.presupuestoHtml), datosProyecto()), `presupuesto-${safe}-${p.quoteNumber || ""}.html`)} title="Sin fotos y con tonos suaves, para imprimir" style={btn(P.accent, "#fff")}>Descargar</button>
                <button
                  onClick={() => descargar(conDatosProyecto(versionImprimible(doc.presupuestoHtml), { ...datosProyecto(), costos: buildCostos(p.quoteSnapshot || {}) }), `proyecto-cerrado-${safe}-${p.quoteNumber || ""}.html`)}
                  title="Incluye costos internos. No enviar al cliente."
                  style={btn("#2A4A47", "#fff")}
                >
                  Descargar para proyectos cerrados
                </button>
              </div>
            </div>
            <DocFrame html={doc.presupuestoHtml} editing={false} frameRef={presFrame} />
          </>
        ) : (
          <div style={{ fontSize: 12, color: P.textDim, fontFamily: font }}>Aún no hay presupuesto guardado para este proyecto.</div>
        )}
      </Section>

      {/* Contrato exacto, editable */}
      <Section title="Contrato">
        {contratoHtml ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
              <div style={{ fontSize: 12, fontFamily: font, color: p.contratoEditado ? P.accent : P.textMuted, fontWeight: p.contratoEditado ? 700 : 400 }}>
                {editando
                  ? "Editando: haz clic en el texto del contrato para modificarlo"
                  : esUltima && p.contratoEditado ? `Versión final editada el ${fechaHora(p.contratoEditado.fecha)}` : `Original enviado el ${fechaHora(doc.fecha)}`}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {editando ? (
                  <>
                    <button onClick={cancelarEdicion} style={btn("transparent", P.textMuted, `1px solid ${P.border}`)}>Cancelar</button>
                    <button onClick={guardarContrato} style={btn(P.success, "#fff")}>Guardar cambios</button>
                  </>
                ) : (
                  <>
                    {esUltima && <button onClick={() => setEditando(true)} style={btn("#2A4A47", "#fff")}>Editar contrato</button>}
                    {esUltima && p.contratoEditado && <button onClick={restaurarOriginal} style={btn("transparent", P.warn, `1px solid ${P.warn}`)}>Volver al original</button>}
                    <button onClick={() => contFrame.current?.contentWindow.print()} style={btn(P.cardAlt, P.text, `1px solid ${P.border}`)}>Imprimir / PDF</button>
                    <button onClick={() => descargar(conDatosProyecto(contratoHtml, datosProyecto()), `contrato-${safe}-${p.quoteNumber || ""}.html`)} style={btn(P.accent, "#fff")}>Descargar</button>
                  </>
                )}
              </div>
            </div>
            <DocFrame key={contratoKey} html={contratoHtml} editing={editando} frameRef={contFrame} />
          </>
        ) : (
          <div style={{ fontSize: 12, color: P.textDim, fontFamily: font }}>Aún no hay contrato guardado para este proyecto.</div>
        )}
      </Section>

      <div style={{ textAlign: "center", marginTop: 8 }}>
        <button onClick={eliminar} style={{ background: "transparent", border: "none", color: P.textDim, fontFamily: font, fontSize: 12, textDecoration: "underline", cursor: "pointer" }}>
          Eliminar proyecto
        </button>
      </div>
    </div>
  );
}
