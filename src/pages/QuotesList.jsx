import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { P, font, fontHeading, fmt, fmtDate, genId } from "../data/constants";
import { TextInput } from "../components/ui";
import { storage, cloudStorage } from "../lib/storage";
import { projectIdFor } from "../lib/projects";

const statusColors = {
  borrador: { bg: "#FEF3C7", text: "#92400E", label: "Borrador" },
  listo: { bg: "#DCFCE7", text: "#16A34A", label: "Listo" },
  enviado: { bg: "#DBEAFE", text: "#1D4ED8", label: "Enviado" },
};

function StatusBadge({ status }) {
  const s = statusColors[status] || statusColors.listo;
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, fontFamily: font,
      background: s.bg, color: s.text, padding: "2px 8px",
      borderRadius: 10, whiteSpace: "nowrap",
    }}>
      {s.label}
    </span>
  );
}

export default function QuotesList() {
  const navigate = useNavigate();
  const [quotes, setQuotes] = useState([]);
  const [cloudQuotes, setCloudQuotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingCloud, setLoadingCloud] = useState(true);
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [filter, setFilter] = useState("todos");
  const [tab, setTab] = useState("nube");

  useEffect(() => {
    setQuotes(storage.list());
    setLoading(false);
  }, []);

  useEffect(() => {
    cloudStorage.listQuotes().then((q) => {
      setCloudQuotes(q);
      setLoadingCloud(false);
    }).catch(() => setLoadingCloud(false));
  }, []);

  const handleDuplicate = (q) => {
    const label = prompt("Nombre de la versión:", (q.versionLabel ? q.versionLabel.replace(/\d+$/, (m) => +m + 1) : "Volumen 2"));
    if (label === null) return;
    const newId = genId();
    // La nueva versión pertenece al mismo proyecto que la original.
    const copy = { ...q, id: newId, quoteNumber: storage.nextNumber(), createdAt: Date.now(), updatedAt: Date.now(), status: "borrador", versionLabel: label || "", projectId: q.projectId || projectIdFor(q.id) };
    storage.save(copy);
    setQuotes(storage.list());
    navigate(`/editar/${newId}`);
  };

  const handleDelete = (id) => {
    if (!confirm("¿Eliminar esta cotización?")) return;
    setDeletingId(id);
    storage.del(id);
    setQuotes(quotes.filter((q) => q.id !== id));
    setDeletingId(null);
  };

  const handleCloudDelete = async (id) => {
    if (!confirm("¿Eliminar esta cotización de la nube? También se eliminará el documento de Google.")) return;
    setDeletingId(id);
    await cloudStorage.deleteQuote(id);
    setCloudQuotes(cloudQuotes.filter((q) => q.id !== id));
    setDeletingId(null);
  };

  const localFiltered = quotes
    .filter((q) => {
      if (filter === "borradores") return q.status === "borrador";
      if (filter === "listos") return q.status !== "borrador";
      return true;
    })
    .filter(
      (q) =>
        !search.trim() ||
        (q.client?.name || "").toLowerCase().includes(search.toLowerCase()) ||
        q.id.toLowerCase().includes(search.toLowerCase()) ||
        String(q.quoteNumber || "").includes(search)
    );

  const cloudFiltered = cloudQuotes
    .filter(
      (q) =>
        !search.trim() ||
        (q.clientName || "").toLowerCase().includes(search.toLowerCase()) ||
        (q.id || "").toLowerCase().includes(search.toLowerCase()) ||
        (q.modelName || "").toLowerCase().includes(search.toLowerCase())
    );

  const countBorradores = quotes.filter((q) => q.status === "borrador").length;
  const countListos = quotes.filter((q) => q.status !== "borrador").length;

  const tabs = [
    { key: "nube", label: `Guardadas (${cloudQuotes.length})` },
    { key: "local", label: `Local (${quotes.length})` },
  ];

  const filters = [
    { key: "todos", label: `Todos (${quotes.length})` },
    { key: "borradores", label: `Borradores (${countBorradores})` },
    { key: "listos", label: `Listos (${countListos})` },
  ];

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 700, color: P.text, fontFamily: fontHeading }}>Mis cotizaciones</h2>
        <div style={{ fontSize: 12, color: P.textDim, fontFamily: font }}>
          {cloudQuotes.length} en la nube · {quotes.length} en este dispositivo
        </div>
      </div>

      {/* Tab selector: Nube / Local */}
      <div style={{ display: "flex", gap: 0, marginBottom: 14, borderRadius: 10, overflow: "hidden", border: `1px solid ${P.border}` }}>
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              flex: 1, padding: "10px 14px", fontSize: 13, fontWeight: 700,
              fontFamily: font, cursor: "pointer", transition: "all .15s",
              background: tab === t.key ? P.accent : P.card,
              color: tab === t.key ? "#fff" : P.textMuted,
              border: "none",
            }}
          >
            {t.key === "nube" ? "☁ " : "💾 "}{t.label}
          </button>
        ))}
      </div>

      {tab === "local" && (
        <div style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
          {filters.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              style={{
                padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600,
                fontFamily: font, cursor: "pointer", transition: "all .15s",
                background: filter === f.key ? P.accent : P.card,
                color: filter === f.key ? "#fff" : P.textMuted,
                border: `1px solid ${filter === f.key ? P.accent : P.border}`,
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      <TextInput label="" value={search} onChange={setSearch} placeholder="Buscar por cliente, modelo o ID..." />

      {/* NUBE TAB */}
      {tab === "nube" && (
        <>
          {loadingCloud && <div style={{ textAlign: "center", color: P.textDim, padding: 20, fontFamily: font }}>Cargando cotizaciones...</div>}
          {!loadingCloud && cloudFiltered.length === 0 && (
            <div style={{ textAlign: "center", padding: "40px 20px", color: P.textDim, fontFamily: font }}>
              {cloudQuotes.length === 0 ? "No hay cotizaciones guardadas en la nube. Se guardan al enviar por email." : "No hay resultados para tu búsqueda."}
            </div>
          )}

          {cloudFiltered.map((q) => (
            <div
              key={q.id}
              style={{
                background: P.card, borderRadius: 12, padding: "14px 16px", marginBottom: 10,
                border: `1px solid ${P.border}`,
                boxShadow: P.shadow,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: P.text, fontFamily: font, letterSpacing: "-0.02em" }}>
                      {q.clientName || "Sin nombre"}
                    </div>
                    <StatusBadge status={q.estado || "enviado"} />
                  </div>
                  <div style={{ fontSize: 11, color: P.textDim, fontFamily: font, marginBottom: 6 }}>
                    {q.modelName} · {q.mt2} m² · {q.createdAt}
                  </div>
                  {q.clientEmail && (
                    <div style={{ fontSize: 11, color: P.textMuted, fontFamily: font }}>{q.clientEmail}</div>
                  )}
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: P.accent, fontFamily: font, letterSpacing: "-0.02em" }}>
                    {fmt(q.total || 0)}
                  </div>
                  <div style={{ display: "flex", gap: 6, marginTop: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                    <button
                      onClick={() => navigate(`/cotizacion/${q.id}?cloud=1`)}
                      style={{
                        background: P.accent, border: "none", color: "#fff", fontSize: 11,
                        cursor: "pointer", fontFamily: font, padding: "3px 10px", borderRadius: 6, fontWeight: 600,
                      }}
                    >
                      Abrir
                    </button>
                    {q.docUrl && (
                      <button
                        onClick={() => window.open(q.docUrl, "_blank")}
                        style={{
                          background: "#1a73e8", border: "none", color: "#fff", fontSize: 11,
                          cursor: "pointer", fontFamily: font, padding: "3px 10px", borderRadius: 6, fontWeight: 600,
                        }}
                      >
                        Ver Doc
                      </button>
                    )}
                    <button
                      onClick={() => handleCloudDelete(q.id)}
                      disabled={deletingId === q.id}
                      style={{
                        background: "transparent", border: "none", color: P.textDim, fontSize: 11,
                        cursor: "pointer", fontFamily: font, padding: "2px 6px",
                      }}
                    >
                      {deletingId === q.id ? "..." : "Eliminar"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </>
      )}

      {/* LOCAL TAB */}
      {tab === "local" && (
        <>
          {loading && <div style={{ textAlign: "center", color: P.textDim, padding: 20, fontFamily: font }}>Cargando...</div>}
          {!loading && localFiltered.length === 0 && (
            <div style={{ textAlign: "center", padding: "40px 20px", color: P.textDim, fontFamily: font }}>
              {quotes.length === 0 ? "Aún no has generado cotizaciones en este dispositivo." : "No hay resultados para tu búsqueda."}
            </div>
          )}

          {localFiltered.map((q) => (
            <div
              key={q.id}
              onClick={() => q.status === "borrador" ? navigate(`/editar/${q.id}`) : navigate(`/cotizacion/${q.id}`)}
              style={{
                background: P.card, borderRadius: 12, padding: "14px 16px", marginBottom: 10,
                border: `1px solid ${q.status === "borrador" ? "#FDE68A" : P.border}`,
                cursor: "pointer", position: "relative",
                boxShadow: P.shadow, transition: "box-shadow .15s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: P.text, fontFamily: font, letterSpacing: "-0.02em" }}>
                      {q.client?.name || "Sin nombre"}
                    </div>
                    <StatusBadge status={q.status || "listo"} />
                  </div>
                  {q.versionLabel && (
                    <div style={{ fontSize: 11, fontWeight: 700, color: P.accent, fontFamily: font, marginBottom: 2 }}>{q.versionLabel}</div>
                  )}
                  <div style={{ fontSize: 11, color: P.textDim, fontFamily: font, marginBottom: 6 }}>
                    N° {q.quoteNumber || q.id} · {fmtDate(q.updatedAt || q.createdAt)}
                  </div>
                  <div style={{ display: "flex", gap: 12, fontSize: 12, color: P.textMuted, fontFamily: font, flexWrap: "wrap" }}>
                    <span>{q.modelName}</span>
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: P.accent, fontFamily: font, letterSpacing: "-0.02em" }}>
                    {fmt(q.totals?.precio || 0)}
                  </div>
                  <div style={{ display: "flex", gap: 6, marginTop: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                    <button
                      onClick={(e) => { e.stopPropagation(); navigate(`/editar/${q.id}`); }}
                      style={{
                        background: P.accent, border: "none", color: "#fff", fontSize: 11,
                        cursor: "pointer", fontFamily: font, padding: "3px 10px", borderRadius: 6, fontWeight: 600,
                      }}
                    >
                      Editar
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDuplicate(q); }}
                      style={{
                        background: "#DBEAFE", border: "none", color: "#1D4ED8", fontSize: 11,
                        cursor: "pointer", fontFamily: font, padding: "3px 10px", borderRadius: 6, fontWeight: 600,
                      }}
                    >
                      Guardar como
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDelete(q.id); }}
                      disabled={deletingId === q.id}
                      style={{
                        background: "transparent", border: "none", color: P.textDim, fontSize: 11,
                        cursor: "pointer", fontFamily: font, padding: "2px 6px",
                      }}
                    >
                      {deletingId === q.id ? "..." : "Eliminar"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
