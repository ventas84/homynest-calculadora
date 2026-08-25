import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { P, font, fontHeading, fmt, fmtDate } from "../data/constants";
import { TextInput } from "../components/ui";
import { storage } from "../lib/storage";

const statusColors = {
  borrador: { bg: "#FEF3C7", text: "#92400E", label: "Borrador" },
  listo: { bg: "#DCFCE7", text: "#16A34A", label: "Listo" },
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
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [filter, setFilter] = useState("todos");

  useEffect(() => {
    setQuotes(storage.list());
    setLoading(false);
  }, []);

  const handleDelete = (id) => {
    if (!confirm("¿Eliminar esta cotización?")) return;
    setDeletingId(id);
    storage.del(id);
    setQuotes(quotes.filter((q) => q.id !== id));
    setDeletingId(null);
  };

  const filtered = quotes
    .filter((q) => {
      if (filter === "borradores") return q.status === "borrador";
      if (filter === "listos") return q.status !== "borrador";
      return true;
    })
    .filter(
      (q) =>
        !search.trim() ||
        (q.client?.name || "").toLowerCase().includes(search.toLowerCase()) ||
        q.id.toLowerCase().includes(search.toLowerCase())
    );

  const countBorradores = quotes.filter((q) => q.status === "borrador").length;
  const countListos = quotes.filter((q) => q.status !== "borrador").length;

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
          {quotes.length} cotización{quotes.length !== 1 ? "es" : ""} guardada{quotes.length !== 1 ? "s" : ""}
        </div>
      </div>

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

      <TextInput label="" value={search} onChange={setSearch} placeholder="Buscar por cliente o ID..." />

      {loading && <div style={{ textAlign: "center", color: P.textDim, padding: 20, fontFamily: font }}>Cargando...</div>}
      {!loading && filtered.length === 0 && (
        <div style={{ textAlign: "center", padding: "40px 20px", color: P.textDim, fontFamily: font }}>
          {quotes.length === 0 ? "Aún no has generado cotizaciones." : "No hay resultados para tu búsqueda."}
        </div>
      )}

      {filtered.map((q) => (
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
              <div style={{ fontSize: 11, color: P.textDim, fontFamily: font, marginBottom: 6 }}>
                {q.id} · {fmtDate(q.updatedAt || q.createdAt)}
              </div>
              <div style={{ display: "flex", gap: 12, fontSize: 12, color: P.textMuted, fontFamily: font, flexWrap: "wrap" }}>
                <span>{q.modelName}</span>
              </div>
            </div>
            <div style={{ textAlign: "right", flexShrink: 0 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: P.accent, fontFamily: font, letterSpacing: "-0.02em" }}>
                {fmt(q.totals?.precio || 0)}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 6, justifyContent: "flex-end" }}>
                {q.status === "borrador" && (
                  <button
                    onClick={(e) => { e.stopPropagation(); navigate(`/editar/${q.id}`); }}
                    style={{
                      background: P.accent, border: "none", color: "#fff", fontSize: 11,
                      cursor: "pointer", fontFamily: font, padding: "3px 10px", borderRadius: 6, fontWeight: 600,
                    }}
                  >
                    Editar
                  </button>
                )}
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
    </div>
  );
}
