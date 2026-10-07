import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { P, font, fontHeading, fmt } from "../data/constants";
import { TextInput, Tabs } from "../components/ui";
import ProjectsKeyGate from "../components/ProjectsKeyGate";
import { projectsApi, projectsKey, AuthError, STATUS, importarContratosNube } from "../lib/projects";
import { buildProjectDocs } from "./QuoteView";
import { useUf } from "../lib/uf";

export default function ProjectsList() {
  const navigate = useNavigate();
  const { uf: liveUf } = useUf();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [needKey, setNeedKey] = useState(false);
  const [tab, setTab] = useState("por_cerrar");
  const [search, setSearch] = useState("");

  const [importando, setImportando] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    let data;
    try {
      data = await projectsApi.list();
      setProjects(data.projects || []);
      setNeedKey(false);
    } catch (e) {
      if (e instanceof AuthError) setNeedKey(true);
      else setError(e.message);
      return;
    } finally {
      setLoading(false);
    }
    setImportando(true);
    try {
      const creados = await importarContratosNube({
        proyectos: data.projects || [],
        ignored: data.ignored || [],
        buildDocs: (q, cd) => buildProjectDocs(q, cd, liveUf),
      });
      if (creados > 0) setProjects(((await projectsApi.list()).projects) || []);
    } catch {}
    setImportando(false);
  };

  useEffect(() => { load(); }, []);

  if (needKey) return <ProjectsKeyGate onReady={load} error={!loading && projectsKey.get() ? "Clave incorrecta." : ""} />;

  const q = search.trim().toLowerCase();
  const filtered = projects
    .filter((p) => (p.status || "por_cerrar") === tab)
    .filter((p) => !q || [p.cliente, p.modelo, p.comuna, String(p.quoteNumber)].some((s) => (s || "").toLowerCase().includes(q)));
  const count = (s) => projects.filter((p) => (p.status || "por_cerrar") === s).length;

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 700, color: P.text, fontFamily: fontHeading }}>Proyectos</h2>
        <div style={{ fontSize: 12, color: P.textDim, fontFamily: font }}>
          Presupuestos con contrato, pagos y fabricación
        </div>
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        items={[
          { key: "por_cerrar", label: `Por cerrar (${count("por_cerrar")})` },
          { key: "cerrado", label: `Cerrados (${count("cerrado")})` },
        ]}
      />

      <TextInput label="" value={search} onChange={setSearch} placeholder="Buscar por cliente, modelo, comuna o N°..." />

      {loading && <div style={{ textAlign: "center", color: P.textDim, padding: 20, fontFamily: font }}>Cargando proyectos...</div>}
      {importando && (
        <div style={{ textAlign: "center", color: P.textMuted, padding: "6px 0 12px", fontFamily: font, fontSize: 12 }}>
          Buscando contratos enviados que aún no están en Proyectos...
        </div>
      )}
      {error && <div style={{ textAlign: "center", color: P.warn, padding: 20, fontFamily: font, fontSize: 13 }}>No se pudieron cargar los proyectos: {error}</div>}
      {!loading && !error && filtered.length === 0 && (
        <div style={{ textAlign: "center", padding: "40px 20px", color: P.textDim, fontFamily: font, fontSize: 13, lineHeight: 1.6 }}>
          {projects.length === 0
            ? 'Aún no hay proyectos. Los contratos enviados por email aparecen aquí automáticamente; también puedes usar "Enviar a Proyectos" en una cotización.'
            : "No hay proyectos en esta pestaña."}
        </div>
      )}

      {filtered.map((p) => {
        const st = STATUS[p.status] || STATUS.por_cerrar;
        return (
          <div
            key={p.id}
            onClick={() => navigate(`/proyectos/${p.id}`)}
            style={{ background: P.card, borderRadius: 12, padding: "14px 16px", marginBottom: 10, border: `1px solid ${P.border}`, boxShadow: P.shadow, cursor: "pointer" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: P.text, fontFamily: font }}>{p.cliente || "Sin nombre"}</div>
                  <span style={{ fontSize: 10, fontWeight: 700, fontFamily: font, background: st.bg, color: st.text, padding: "2px 8px", borderRadius: 10 }}>{st.label}</span>
                </div>
                <div style={{ fontSize: 11, color: P.textDim, fontFamily: font }}>
                  {p.quoteNumber ? `N° ${p.quoteNumber} · ` : ""}{p.modelo}{p.comuna ? ` · ${p.comuna}` : ""}
                </div>
              </div>
              <div style={{ fontSize: 16, fontWeight: 800, color: P.accent, fontFamily: font, whiteSpace: "nowrap" }}>{fmt(p.precio || 0)}</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: P.textMuted, fontFamily: font, marginTop: 8 }}>
              <span>{p.fechaContrato ? `Contrato del ${p.fechaContrato.split("-").reverse().join("-")}` : ""}</span>
              {p.contratoEditado && <span style={{ color: P.accent, fontWeight: 700 }}>Contrato editado</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
