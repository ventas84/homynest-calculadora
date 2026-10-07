import { useState } from "react";
import { P, font, fontHeading } from "../data/constants";
import { projectsKey } from "../lib/projects";

export default function ProjectsKeyGate({ onReady, error }) {
  const [value, setValue] = useState("");
  const submit = (e) => {
    e.preventDefault();
    if (!value.trim()) return;
    projectsKey.set(value.trim());
    onReady();
  };
  return (
    <form onSubmit={submit} style={{ background: P.card, border: `1px solid ${P.border}`, borderRadius: 12, padding: "24px 20px", boxShadow: P.shadow, textAlign: "center" }}>
      <div style={{ fontFamily: fontHeading, fontWeight: 700, fontSize: 16, color: P.text, marginBottom: 6 }}>Clave de proyectos</div>
      <div style={{ fontFamily: font, fontSize: 12, color: P.textDim, marginBottom: 16, lineHeight: 1.5 }}>
        Los proyectos tienen datos de clientes y pagos. Ingresa la clave una vez en este dispositivo.
      </div>
      <input
        type="password"
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Clave"
        style={{ width: "100%", padding: "10px 12px", fontSize: 15, fontFamily: font, border: `1px solid ${P.border}`, borderRadius: 8, background: P.inputBg, color: P.text, boxSizing: "border-box", marginBottom: 12 }}
      />
      {error && <div style={{ color: P.warn, fontSize: 12, fontFamily: font, marginBottom: 10 }}>{error}</div>}
      <button type="submit" style={{ width: "100%", padding: "11px 16px", background: P.accent, color: "#fff", border: "none", borderRadius: 8, fontFamily: fontHeading, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
        Entrar
      </button>
    </form>
  );
}
