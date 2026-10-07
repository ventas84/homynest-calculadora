import { Routes, Route, useNavigate, useLocation } from "react-router-dom";
import { P, font, fontHeading } from "./data/constants";
import CalculatorPage from "./pages/Calculator";
import QuotesList from "./pages/QuotesList";
import QuoteView from "./pages/QuoteView";
import ProjectsList from "./pages/ProjectsList";
import ProjectView from "./pages/ProjectView";

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const isQuoteView = location.pathname.startsWith("/cotizacion/") || location.pathname.startsWith("/p/");
  const isEditing = location.pathname.startsWith("/editar/");
  const isProjects = location.pathname.startsWith("/proyectos");

  return (
    <div
      style={{
        minHeight: "100vh",
        background: P.bg,
        color: P.text,
        fontFamily: font,
        padding: isQuoteView ? 0 : "20px 16px 40px",
        maxWidth: isQuoteView ? "none" : location.pathname.startsWith("/proyectos/") ? 900 : 520,
        margin: "0 auto",
        overflow: isQuoteView ? "visible" : undefined,
        boxSizing: "border-box",
      }}
    >
      {!isQuoteView && (
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: P.accent, fontFamily: fontHeading }}>
                HOMYNEST
              </div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-0.03em", color: P.text, fontFamily: fontHeading }}>
                {isProjects ? "Proyectos" : location.pathname === "/cotizaciones" ? "Cotizaciones" : isEditing ? "Editar cotización" : "Calculadora"}
              </h1>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
              {[
                { to: "/", label: "Calculadora", show: location.pathname !== "/" },
                { to: "/cotizaciones", label: "Cotizaciones", show: location.pathname !== "/cotizaciones" },
                { to: "/proyectos", label: "Proyectos", show: location.pathname !== "/proyectos" },
              ].filter((b) => b.show).map((b) => (
                <button
                  key={b.to}
                  onClick={() => navigate(b.to)}
                  style={{
                    background: P.card, border: `1px solid ${P.border}`, color: P.primaryDark,
                    padding: "8px 12px", borderRadius: 8, cursor: "pointer", fontSize: 13,
                    fontFamily: font, fontWeight: 600, boxShadow: P.shadow, transition: "all .15s ease",
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <Routes>
        <Route path="/" element={<CalculatorPage />} />
        <Route path="/editar/:id" element={<CalculatorPage />} />
        <Route path="/cotizaciones" element={<QuotesList />} />
        <Route path="/cotizacion/:id" element={<QuoteView />} />
        <Route path="/p/:code" element={<QuoteView />} />
        <Route path="/proyectos" element={<ProjectsList />} />
        <Route path="/proyectos/:id" element={<ProjectView />} />
      </Routes>

      {!isQuoteView && (
        <div style={{ textAlign: "center", marginTop: 20, fontSize: 10, color: P.textDim, fontFamily: font }}>
          Datos enlazados a "Valor transporte por comuna" · Modelos 2026
        </div>
      )}
    </div>
  );
}
