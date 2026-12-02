import { useState, useMemo, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  C, PRESETS, EXTRAS, DEFAULT_TERMS, DEFAULT_TERMS_CASA, DEFAULT_TERMS_ADIC,
  DEFAULT_HEADER_TEXT, DEFAULT_VALIDEZ, P, font, fontHeading, fmt, fmtNum, genId,
} from "../data/constants";
import {
  MoneyInput, TextInput, NumInput, Toggle, Line, Section, SubHead,
  Divider, Tabs, PresetChips, ComunaSearch, SaveQuoteModal,
} from "../components/ui";
import { storage } from "../lib/storage";
import { useUf } from "../lib/uf";
import { projectsApi, projectsKey, projectIdFor } from "../lib/projects";

function CalcModulos({ editQuote }) {
  const navigate = useNavigate();
  const [activePreset, setActivePreset] = useState("m36");
  const [m3x6bc, setM3x6bc] = useState(1);
  const [m3x6b, setM3x6b] = useState(0);
  const [m3x6v, setM3x6v] = useState(1);
  const [m35x7bc, setM35x7bc] = useState(0);
  const [m35x7b, setM35x7b] = useState(0);
  const [m35x7v, setM35x7v] = useState(0);
  const [m3x75bc, setM3x75bc] = useState(0);
  const [m3x10bc, setM3x10bc] = useState(0);
  const [m3x15bc, setM3x15bc] = useState(0);
  const [cant50, setCant50] = useState(0);
  const [val50, setVal50] = useState(C.add50);
  const [inclEstruct, setInclEstruct] = useState(false);
  const [valEstruct, setValEstruct] = useState(C.estructVent);
  const [inclDescMuro, setInclDescMuro] = useState(false);
  const [valDescMuro, setValDescMuro] = useState(C.descMuroVent);
  const [inclCocina, setInclCocina] = useState(true);
  const [valCocina, setValCocina] = useState(C.cocina);
  const [banos, setBanos] = useState(1);
  const [valBano, setValBano] = useState(C.bano);
  const [inclVent, setInclVent] = useState(true);
  const [valVent, setValVent] = useState(C.vent36);
  const [inclHoja, setInclHoja] = useState(true);
  const [valHoja, setValHoja] = useState(C.hoja);
  const [inclApoyos, setInclApoyos] = useState(true);
  const [valApoyo, setValApoyo] = useState(C.apoyo);
  const [cantApoyos, setCantApoyos] = useState(2);
  const [viaticos, setViaticos] = useState(C.viaticos);
  const [valPuerta, setValPuerta] = useState(C.descPuerta);
  const [valIzaje, setValIzaje] = useState(C.izajeFijo);
  const [selectedComuna, setSelectedComuna] = useState(null);
  const [extras, setExtras] = useState(() =>
    EXTRAS.reduce((acc, ex) => ({ ...acc, [ex.id]: { on: false, qty: ex.defaultQty, price: ex.defaultPrice } }), {})
  );
  const [customExtras, setCustomExtras] = useState([]);
  const [precio, setPrecio] = useState(23500000);
  const [margenObj, setMargenObj] = useState(18);
  const [showModal, setShowModal] = useState(false);
  const [showDraftModal, setShowDraftModal] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editQuote || !editQuote.items) return;
    const it = editQuote.items;
    setActivePreset(editQuote.preset || null);
    setM3x6bc(it.m3x6bc ?? 1); setM3x6b(it.m3x6b ?? 0); setM3x6v(it.m3x6v ?? 1);
    setM35x7bc(it.m35x7bc ?? 0); setM35x7b(it.m35x7b ?? 0); setM35x7v(it.m35x7v ?? 0);
    setM3x75bc(it.m3x75bc ?? 0); setM3x10bc(it.m3x10bc ?? 0); setM3x15bc(it.m3x15bc ?? 0);
    setCant50(it.cant50 ?? 0); setVal50(it.val50 ?? C.add50);
    setInclEstruct(it.inclEstruct ?? false); setValEstruct(it.valEstruct ?? C.estructVent);
    setInclDescMuro(it.inclDescMuro ?? false); setValDescMuro(it.valDescMuro ?? C.descMuroVent);
    setInclCocina(it.inclCocina ?? true); setValCocina(it.valCocina ?? C.cocina);
    setBanos(it.banos ?? 1); setValBano(it.valBano ?? C.bano);
    setInclVent(it.inclVent ?? true); setValVent(it.valVent ?? C.vent36);
    setInclHoja(it.inclHoja ?? true); setValHoja(it.valHoja ?? C.hoja);
    setInclApoyos(it.inclApoyos ?? true); setValApoyo(it.valApoyo ?? C.apoyo);
    // Viáticos base pasó de 200.000 a 300.000: las cotizaciones con el valor anterior se actualizan al editarlas.
    setCantApoyos(it.cantApoyos ?? 2); setViaticos(it.viaticos == null || it.viaticos === 200000 ? C.viaticos : it.viaticos);
    setValPuerta(it.valPuerta ?? C.descPuerta); setValIzaje(it.valIzaje ?? C.izajeFijo);
    setPrecio(editQuote.totals?.precio ?? 23500000);
    setSelectedComuna(editQuote.comuna || null);
    if (editQuote.extras) {
      setExtras(() => {
        const base = EXTRAS.reduce((acc, ex) => ({ ...acc, [ex.id]: { on: false, qty: ex.defaultQty, price: ex.defaultPrice } }), {});
        Object.entries(editQuote.extras).forEach(([id, val]) => {
          if (base[id]) base[id] = { on: true, qty: val.qty, price: val.price };
        });
        return base;
      });
    }
    if (editQuote.customExtras) setCustomExtras(editQuote.customExtras);
  }, [editQuote]);

  const toggleExtra = (id) => { setExtras((prev) => ({ ...prev, [id]: { ...prev[id], on: !prev[id].on } })); clearPreset(); };
  const setExtraQty = (id, qty) => setExtras((prev) => ({ ...prev, [id]: { ...prev[id], qty } }));
  const setExtraPrice = (id, price) => setExtras((prev) => ({ ...prev, [id]: { ...prev[id], price } }));

  const applyPreset = (preset) => {
    const v = preset.v;
    setActivePreset(preset.id);
    setM3x6bc(v.m3x6bc); setM3x6b(v.m3x6b); setM3x6v(v.m3x6v);
    setM35x7bc(v.m35x7bc ?? 0); setM35x7b(v.m35x7b); setM35x7v(v.m35x7v);
    setM3x75bc(v.m3x75bc ?? 0); setM3x10bc(v.m3x10bc ?? 0); setM3x15bc(v.m3x15bc ?? 0);
    setCant50(v.cant50); setVal50(v.val50);
    setInclEstruct(v.inclEstruct ?? false); setValEstruct(v.valEstruct ?? C.estructVent);
    setInclDescMuro(v.inclDescMuro ?? false); setValDescMuro(v.valDescMuro ?? C.descMuroVent);
    setInclCocina(v.inclCocina); setValCocina(v.valCocina);
    setBanos(v.banos); setValBano(v.valBano);
    setInclVent(v.inclVent); setValVent(v.valVent);
    setInclHoja(v.inclHoja); setValHoja(v.valHoja);
    setInclApoyos(v.inclApoyos); setValApoyo(v.valApoyo); setCantApoyos(v.cantApoyos);
    setViaticos(v.viaticos); setPrecio(v.precio);
  };

  const clearPreset = () => activePreset && setActivePreset(null);

  const totalMod3x6 = m3x6bc + m3x6b + m3x6v;
  const totalMod35x7 = m35x7bc + m35x7b + m35x7v;
  const totalModulos = totalMod3x6 + totalMod35x7 + m3x75bc + m3x10bc + m3x15bc;
  const mt2 = totalMod3x6 * 18 + totalMod35x7 * 24.5 + m3x75bc * 22.5 + m3x10bc * 30 + m3x15bc * 45 + cant50 * 1.5;

  const calc = useMemo(() => {
    const costoMods = m3x6bc * C.m3x6bc + m3x6b * C.m3x6b + m3x6v * C.m3x6v + m35x7bc * C.m35x7bc + m35x7b * C.m35x7b + m35x7v * C.m35x7v + m3x75bc * C.m3x75bc + m3x10bc * C.m3x10bc + m3x15bc * C.m3x15bc;
    const cAdd50 = cant50 * val50;
    const cEstruct = inclEstruct ? valEstruct : 0;
    const cDescMuro = inclDescMuro ? valDescMuro : 0;
    const cCocina = inclCocina ? valCocina : 0;
    const cBanos = banos * valBano;
    const cVent = inclVent ? valVent : 0;
    const cHoja = inclHoja ? valHoja : 0;
    const cApoyos = inclApoyos ? valApoyo * cantApoyos : 0;
    const cPuerta = totalModulos * valPuerta;
    const cIzaje = valIzaje;
    const cExtras = Object.entries(extras).reduce((sum, [, ex]) => sum + (ex.on ? ex.qty * ex.price : 0), 0) + customExtras.reduce((sum, ce) => sum + (ce.value || 0), 0);
    const costoTotal = costoMods + cAdd50 + cEstruct - cDescMuro + cCocina + cBanos + cVent + cHoja + cApoyos + viaticos - cPuerta + cIzaje;
    const precioMinimo = Math.ceil(costoTotal / (1 - margenObj / 100));
    const transComuna = selectedComuna ? selectedComuna.transporte : 0;
    const izajeComuna = selectedComuna ? selectedComuna.izaje : 0;
    const totalLog = transComuna + izajeComuna;
    const ganancia = precio - costoTotal;
    const margen = precio > 0 ? (ganancia / precio) * 100 : 0;
    const bajoMargen = margen < margenObj;
    return { costoMods, cAdd50, cEstruct, cDescMuro, cCocina, cBanos, cVent, cHoja, cApoyos, cPuerta, cIzaje, cExtras, costoTotal, precioMinimo, transComuna, izajeComuna, totalLog, ganancia, margen, bajoMargen };
  }, [m3x6bc, m3x6b, m3x6v, m35x7bc, m35x7b, m35x7v, m3x75bc, m3x10bc, m3x15bc, cant50, val50, inclEstruct, valEstruct, inclDescMuro, valDescMuro, inclCocina, valCocina, banos, valBano, inclVent, valVent, inclHoja, valHoja, inclApoyos, valApoyo, cantApoyos, viaticos, valPuerta, valIzaje, totalModulos, extras, customExtras, selectedComuna, precio, margenObj]);

  const buildQuote = (clientInfo, status) => {
    const preset = PRESETS.find((p) => p.id === activePreset);
    return {
      id: editQuote?.id || genId(),
      quoteNumber: editQuote?.quoteNumber || storage.nextNumber(),
      createdAt: editQuote?.createdAt || Date.now(),
      updatedAt: Date.now(),
      client: clientInfo,
      status,
      preset: activePreset,
      modelName: preset ? `${preset.label} — ${preset.sub}` : `Personalizado · ${totalModulos} mód · ${mt2} m²`,
      versionLabel: editQuote?.versionLabel || "",
      terms: editQuote?.terms || [...DEFAULT_TERMS],
      headerText: editQuote?.headerText || DEFAULT_HEADER_TEXT,
      validez: editQuote?.validez || DEFAULT_VALIDEZ,
      totalModulos, mt2,
      items: {
        m3x6bc, m3x6b, m3x6v, m35x7bc, m35x7b, m35x7v, m3x75bc, m3x10bc, m3x15bc,
        cant50, val50, inclEstruct, valEstruct, inclDescMuro, valDescMuro,
        inclCocina, valCocina, banos, valBano,
        inclVent, valVent, inclHoja, valHoja,
        inclApoyos, valApoyo, cantApoyos, viaticos, valPuerta, valIzaje,
      },
      extras: Object.fromEntries(Object.entries(extras).filter(([, v]) => v.on).map(([k, v]) => [k, { qty: v.qty, price: v.price }])),
      customExtras: customExtras.filter((ce) => ce.name && ce.value),
      contractData: editQuote?.contractData,
      customPlano: editQuote?.customPlano,
      customGaleria: editQuote?.customGaleria,
      ufM2: editQuote?.ufM2,
      presupuestoEdit: editQuote?.presupuestoEdit,
      projectId: editQuote?.projectId,
      projectSyncedAt: editQuote?.projectSyncedAt,
      // contratoEditado no se conserva: el precio o los m² pueden cambiar y el texto editado quedaría desactualizado.
      comuna: selectedComuna,
      totals: {
        costoTotal: calc.costoTotal, precio, ganancia: calc.ganancia, margen: calc.margen,
        totalLog: calc.totalLog,
        breakdown: {
          fabricacion: calc.costoMods, add50: calc.cAdd50, estruct: calc.cEstruct, descMuro: calc.cDescMuro,
          cocina: calc.cCocina, banos: calc.cBanos, ventanas: calc.cVent,
          hojalateria: calc.cHoja, apoyos: calc.cApoyos, viaticos,
          descPuerta: calc.cPuerta, izaje: calc.cIzaje,
        },
      },
    };
  };

  const handleSaveDraft = (clientInfo) => {
    setSaving(true);
    const quote = buildQuote(clientInfo, "borrador");
    const ok = storage.save(quote);
    setSaving(false);
    if (ok) {
      setShowDraftModal(false);
      navigate("/cotizaciones");
    } else {
      alert("Error al guardar. Intenta de nuevo.");
    }
  };

  const handleSaveQuote = (clientInfo) => {
    setSaving(true);
    const quote = buildQuote(clientInfo, "listo");
    const ok = storage.save(quote);
    setSaving(false);
    if (ok) {
      setShowModal(false);
      navigate(`/cotizacion/${quote.id}`);
    } else {
      alert("Error al guardar. Intenta de nuevo.");
    }
  };

  const handleSaveAs = () => {
    const label = prompt("Nombre de la versión:", editQuote?.versionLabel ? editQuote.versionLabel.replace(/\d+$/, (m) => +m + 1) : "Volumen 2");
    if (label === null) return;
    const clientInfo = editQuote?.client || { name: "", email: "", phone: "" };
    const quote = buildQuote(clientInfo, "borrador");
    quote.id = genId();
    quote.quoteNumber = storage.nextNumber();
    quote.createdAt = Date.now();
    quote.versionLabel = label || "";
    // La nueva versión pertenece al mismo proyecto que la original.
    quote.projectId = editQuote?.projectId || projectIdFor(editQuote.id);
    const ok = storage.save(quote);
    if (ok) navigate(`/editar/${quote.id}`);
  };

  return (
    <div>
      <PresetChips active={activePreset} onSelect={applyPreset} />

      <Section title="Módulos">
        <div style={{ background: P.card, borderRadius: 10, padding: "10px 14px 14px", marginBottom: 4, border: `1.5px solid ${P.border}` }}>
          <SubHead>Línea 3×6 (18 m² c/u)</SubHead>
          <NumInput label="Con baño y cocina" value={m3x6bc} onChange={(v) => { setM3x6bc(v); clearPreset(); }} suffix={`× ${fmt(C.m3x6bc)}`} max={6} />
          <NumInput label="Con baño" value={m3x6b} onChange={(v) => { setM3x6b(v); clearPreset(); }} suffix={`× ${fmt(C.m3x6b)}`} max={6} />
          <NumInput label="Vacío" value={m3x6v} onChange={(v) => { setM3x6v(v); clearPreset(); }} suffix={`× ${fmt(C.m3x6v)}`} max={6} />
        </div>
        <div style={{ background: "linear-gradient(135deg, #F0E8DA 0%, #E8DFD0 100%)", borderRadius: 10, padding: "10px 14px 14px", marginTop: 12, marginBottom: 4, border: `1.5px solid ${P.accent}40` }}>
          <SubHead>Línea pro 3,5×7 (24,5 m² c/u)</SubHead>
          <NumInput label="Con baño y cocina" value={m35x7bc} onChange={(v) => { setM35x7bc(v); clearPreset(); }} suffix={`× ${fmt(C.m35x7bc)}`} max={6} />
          <NumInput label="Con baño" value={m35x7b} onChange={(v) => { setM35x7b(v); clearPreset(); }} suffix={`× ${fmt(C.m35x7b)}`} max={6} />
          <NumInput label="Solo (sin baño)" value={m35x7v} onChange={(v) => { setM35x7v(v); clearPreset(); }} suffix={`× ${fmt(C.m35x7v)}`} max={6} />
        </div>
        <div style={{ background: P.card, borderRadius: 10, padding: "10px 14px 14px", marginTop: 12, marginBottom: 4, border: `1.5px solid ${P.border}` }}>
          <SubHead>Módulos largos (3 mt ancho)</SubHead>
          <NumInput label="3×7,5 c+b (22,5 m²)" value={m3x75bc} onChange={(v) => { setM3x75bc(v); clearPreset(); }} suffix={`× ${fmt(C.m3x75bc)}`} max={6} />
          <NumInput label="3×10 c+b (30 m²)" value={m3x10bc} onChange={(v) => { setM3x10bc(v); clearPreset(); }} suffix={`× ${fmt(C.m3x10bc)}`} max={6} />
          <NumInput label="3×15 c+b (45 m²)" value={m3x15bc} onChange={(v) => { setM3x15bc(v); clearPreset(); }} suffix={`× ${fmt(C.m3x15bc)}`} max={6} />
        </div>
        <SubHead>Extensiones</SubHead>
        <NumInput label="50 cm adicional (0,5×3 = 1,5 m²)" value={cant50} onChange={(v) => { setCant50(v); clearPreset(); }} suffix={`× ${fmt(val50)}`} max={10} />
        {cant50 > 0 && <MoneyInput label="Valor c/u 50 cm adicional" value={val50} onChange={setVal50} />}
        <Toggle label="Extra estructura ventanal" checked={inclEstruct} onChange={(v) => { setInclEstruct(v); clearPreset(); }} />
        {inclEstruct && <MoneyInput label="Valor estructura ventanal" value={valEstruct} onChange={setValEstruct} />}
        <Toggle label="Descuento muro vacío para ventanal" checked={inclDescMuro} onChange={(v) => { setInclDescMuro(v); clearPreset(); }} />
        {inclDescMuro && <MoneyInput label="Valor descuento por módulo" value={valDescMuro} onChange={setValDescMuro} />}
        <div style={{ display: "flex", gap: 16, marginTop: 14 }}>
          <div style={{ background: P.cardAlt, borderRadius: 8, padding: "8px 14px", flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 11, color: P.textDim, fontFamily: font }}>Módulos</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: P.text, fontFamily: font }}>{totalModulos}</div>
          </div>
          <div style={{ background: P.cardAlt, borderRadius: 8, padding: "8px 14px", flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 11, color: P.textDim, fontFamily: font }}>m² totales</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: P.accent, fontFamily: font }}>{mt2}</div>
          </div>
        </div>
      </Section>

      <Section title="Adicionales">
        <Toggle label="Mueble de cocina" checked={inclCocina} onChange={(v) => { setInclCocina(v); clearPreset(); }} />
        {inclCocina && <MoneyInput label="Valor mueble cocina" value={valCocina} onChange={setValCocina} />}
        <NumInput label="Muebles de baño (cantidad)" value={banos} onChange={(v) => { setBanos(v); clearPreset(); }} suffix={`× ${fmt(valBano)}`} min={0} max={4} />
        <MoneyInput label="Valor mueble baño (c/u)" value={valBano} onChange={setValBano} />
      </Section>

      <Section title="Ventanas y terminaciones">
        <Toggle label="Ventanas" checked={inclVent} onChange={(v) => { setInclVent(v); clearPreset(); }} />
        {inclVent && <MoneyInput label="Valor ventanas" value={valVent} onChange={setValVent} />}
        <Toggle label="Hojalatería" checked={inclHoja} onChange={(v) => { setInclHoja(v); clearPreset(); }} />
        {inclHoja && <MoneyInput label="Valor hojalatería" value={valHoja} onChange={setValHoja} />}
      </Section>

      <Section title="Logística — Apoyos">
        <Toggle label="Incluir apoyos" checked={inclApoyos} onChange={(v) => { setInclApoyos(v); clearPreset(); }} />
        {inclApoyos && (
          <>
            <MoneyInput label="Valor unitario apoyo" value={valApoyo} onChange={setValApoyo} />
            <NumInput label="Cantidad de apoyos" value={cantApoyos} onChange={(v) => { setCantApoyos(v); clearPreset(); }} min={1} max={20} />
            <div style={{ fontSize: 12, color: P.textDim, fontFamily: font, textAlign: "right", marginTop: -8 }}>
              Subtotal: {fmt(valApoyo * cantApoyos)}
            </div>
          </>
        )}
      </Section>

      <Section title="Adicionales proyecto">
        {EXTRAS.map((ex) => {
          const s = extras[ex.id] || { on: false, qty: ex.defaultQty, price: ex.defaultPrice };
          return (
            <div key={ex.id}>
              <Toggle label={ex.label} checked={s.on} onChange={() => toggleExtra(ex.id)} />
              {s.on && (
                <div style={{ paddingLeft: 12, borderLeft: `2px solid ${P.accent}`, marginBottom: 8, marginTop: 4 }}>
                  <NumInput label={`Cantidad (${ex.unit})`} value={s.qty} onChange={(v) => setExtraQty(ex.id, v)} min={1} max={999} />
                  <MoneyInput label={`Precio ${ex.priceLabel}`} value={s.price} onChange={(v) => setExtraPrice(ex.id, v)} />
                  <div style={{ fontSize: 12, color: P.textDim, fontFamily: font, textAlign: "right", marginTop: -8, marginBottom: 4 }}>
                    Subtotal: {fmt(s.qty * s.price)}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Custom extras */}
        {customExtras.map((ce, i) => (
          <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 8 }}>
            <div style={{ flex: 1 }}>
              <TextInput label={i === 0 ? "Otro" : ""} value={ce.name} onChange={(v) => { const next = [...customExtras]; next[i] = { ...ce, name: v }; setCustomExtras(next); }} placeholder="Nombre del ítem" />
            </div>
            <div style={{ width: 130 }}>
              <MoneyInput label={i === 0 ? "Valor" : ""} value={ce.value} onChange={(v) => { const next = [...customExtras]; next[i] = { ...ce, value: v }; setCustomExtras(next); }} />
            </div>
            <button
              onClick={() => setCustomExtras(customExtras.filter((_, j) => j !== i))}
              style={{ background: "transparent", border: "none", color: P.warn, fontSize: 18, cursor: "pointer", padding: "4px 6px", marginBottom: 10, fontWeight: 700 }}
            >
              ×
            </button>
          </div>
        ))}
        <button
          onClick={() => setCustomExtras([...customExtras, { name: "", value: 0 }])}
          style={{
            width: "100%", padding: "8px 0", background: "transparent", border: `1px dashed ${P.accent}`,
            borderRadius: 8, color: P.accent, fontFamily: font, fontSize: 12, fontWeight: 600, cursor: "pointer", marginTop: 4,
          }}
        >
          + Agregar otro ítem
        </button>
      </Section>

      <Section title="Viáticos base">
        <MoneyInput label="Viáticos y transportes base" value={viaticos} onChange={setViaticos} note="Incluido en el costo total" />
      </Section>

      <Section title="Costos fijos del proyecto">
        <MoneyInput label="Izaje (fijo por proyecto)" value={valIzaje} onChange={setValIzaje} note="Camión pluma. Se suma al costo total" />
        <MoneyInput
          label="Descuento puerta de acceso Maripi (por módulo)"
          value={valPuerta}
          onChange={setValPuerta}
          note={`Se resta ${fmt(valPuerta)} × ${totalModulos} módulo${totalModulos === 1 ? "" : "s"} = ${fmt(valPuerta * totalModulos)} del costo total`}
        />
      </Section>

      <Section title="Margen y precio de venta">
        <NumInput label="Margen objetivo (%)" value={margenObj} onChange={setMargenObj} suffix="%" min={1} max={80} note="Nunca menos que este porcentaje" />
        <div style={{ background: P.cardAlt, borderRadius: 8, padding: "10px 14px", marginBottom: 14 }}>
          <Line label="Precio mínimo sugerido" value={calc.precioMinimo} accent />
          <div style={{ fontSize: 11, color: P.textDim, fontFamily: font, marginTop: 2 }}>
            Precio que garantiza al menos {margenObj}% de margen
          </div>
        </div>
        <MoneyInput label="Precio final al cliente (neto + IVA)" value={precio} onChange={setPrecio} />
        {calc.bajoMargen && (
          <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "12px 14px", marginTop: -8 }}>
            <div style={{ fontSize: 13, color: "#DC2626", fontFamily: font, fontWeight: 700 }}>Margen bajo: {calc.margen.toFixed(1)}%</div>
            <div style={{ fontSize: 12, color: "#991B1B", fontFamily: font, marginTop: 4, lineHeight: 1.5 }}>
              Estas por debajo del {margenObj}% objetivo. Sube el precio a al menos <strong style={{ color: P.accent }}>{fmt(calc.precioMinimo)}</strong> o reduce costos.
            </div>
            <button
              onClick={() => setPrecio(calc.precioMinimo)}
              style={{
                marginTop: 10, background: P.accent, color: "#FFFFFF", border: "none", padding: "8px 16px",
                borderRadius: 6, cursor: "pointer", fontFamily: font, fontSize: 12, fontWeight: 700,
              }}
            >
              Usar precio sugerido ({fmt(calc.precioMinimo)})
            </button>
          </div>
        )}
      </Section>

      <Section title="Resumen de costos — Módulos">
        <Line label="Fabricación módulos" value={calc.costoMods} />
        {calc.cAdd50 > 0 && <Line label={`50 cm adicional (×${cant50})`} value={calc.cAdd50} />}
        {calc.cEstruct > 0 && <Line label="Extra estructura ventanal" value={calc.cEstruct} />}
        {calc.cDescMuro > 0 && <Line label="Descuento muro vacío ventanal" value={-calc.cDescMuro} />}
        {calc.cCocina > 0 && <Line label="Mueble cocina" value={calc.cCocina} />}
        {calc.cBanos > 0 && <Line label={`Mueble(s) baño (×${banos})`} value={calc.cBanos} />}
        {calc.cVent > 0 && <Line label="Ventanas" value={calc.cVent} />}
        {calc.cHoja > 0 && <Line label="Hojalatería" value={calc.cHoja} />}
        {calc.cApoyos > 0 && <Line label={`Apoyos (×${cantApoyos})`} value={calc.cApoyos} />}
        {viaticos > 0 && <Line label="Viáticos base" value={viaticos} />}
        {calc.cIzaje > 0 && <Line label="Izaje (fijo)" value={calc.cIzaje} />}
        {calc.cPuerta > 0 && <Line label={`Descuento puerta de acceso Maripi (×${totalModulos})`} value={-calc.cPuerta} />}
        <Divider />
        <Line label="COSTO TOTAL MÓDULOS" value={calc.costoTotal} bold />
        <Divider />
        <Line label="Precio venta (neto + IVA)" value={precio} />
        <Line label="Ganancia" value={calc.ganancia} bold accent={!calc.bajoMargen} warn={calc.bajoMargen} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0" }}>
          <span style={{ fontSize: 13, fontWeight: 600, fontFamily: font, color: calc.bajoMargen ? "#EF4444" : P.text }}>Margen</span>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 16, fontWeight: 700, fontFamily: font, letterSpacing: "-0.02em", color: calc.bajoMargen ? "#EF4444" : P.accent }}>
              {calc.margen.toFixed(1)}%
            </span>
            {!calc.bajoMargen && <span style={{ fontSize: 10, background: "#DCFCE7", color: "#16A34A", padding: "2px 8px", borderRadius: 10, fontWeight: 700, fontFamily: font }}>OK</span>}
            {calc.bajoMargen && <span style={{ fontSize: 10, background: "#FEF2F2", color: "#DC2626", padding: "2px 8px", borderRadius: 10, fontWeight: 700, fontFamily: font }}>BAJO</span>}
          </div>
        </div>
      </Section>

      {calc.cExtras > 0 && (
        <Section title="Adicionales proyecto (aparte)" borderColor={P.warn}>
          {Object.entries(extras).filter(([, v]) => v.on).map(([id, v]) => {
            const def = EXTRAS.find((e) => e.id === id);
            return <Line key={id} label={`${def.label} (${v.qty} ${def.unit})`} value={v.qty * v.price} />;
          })}
          {customExtras.filter((ce) => ce.name && ce.value).map((ce, i) => (
            <Line key={`custom-${i}`} label={ce.name} value={ce.value} />
          ))}
          <Divider />
          <Line label="Total adicionales proyecto" value={calc.cExtras} bold accent />
          <div style={{ fontSize: 11, color: P.textDim, fontFamily: font, marginTop: 8, textAlign: "center" }}>
            Este valor no se suma al presupuesto de módulos
          </div>
        </Section>
      )}

      <Section title="Logística por comuna (aparte)" borderColor={P.info}>
        <ComunaSearch selected={selectedComuna} onSelect={setSelectedComuna} />
        {selectedComuna ? (
          <div style={{ background: P.cardAlt, borderRadius: 8, padding: "12px 14px", marginTop: 4 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: P.text, fontFamily: font, marginBottom: 8 }}>
              {selectedComuna.nombre} — {selectedComuna.region}
            </div>
            <Line label="Distancia" value={`${fmtNum(selectedComuna.km)} km`} />
            <Line label="Valor izaje" value={selectedComuna.izaje} />
            <Line label="Valor transporte" value={selectedComuna.transporte} />
            <Line label="Valor Maripi" value={selectedComuna.maripi} />
            <Divider />
            <Line label="Total logística comuna" value={calc.totalLog} bold accent />
            <div style={{ fontSize: 11, color: P.textDim, fontFamily: font, marginTop: 8, textAlign: "center" }}>
              Este valor no se suma al costo total de arriba
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: P.textDim, fontFamily: font, textAlign: "center", padding: "8px 0" }}>
            Selecciona una comuna para ver costos de logística
          </div>
        )}
      </Section>

      <div style={{ position: "sticky", bottom: 0, marginTop: 20, padding: "12px 0", background: `linear-gradient(to top, ${P.bg} 60%, transparent)` }}>
        {editQuote && (
          <button
            onClick={handleSaveAs}
            style={{
              width: "100%", padding: "10px 16px", marginBottom: 8, background: "#DBEAFE", color: "#1D4ED8",
              border: "1px solid #93C5FD", borderRadius: 10, fontFamily: fontHeading, fontSize: 13, fontWeight: 700,
              cursor: "pointer", transition: "all .15s ease",
            }}
          >
            Guardar como nueva versión
          </button>
        )}
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={() => setShowDraftModal(true)}
            style={{
              flex: 1, padding: "14px 16px", background: "#FFFBEB", color: "#92400E",
              border: "1px solid #FDE68A", borderRadius: 12, fontFamily: fontHeading, fontSize: 14, fontWeight: 700,
              cursor: "pointer", transition: "all .15s ease",
            }}
          >
            {editQuote ? "Actualizar borrador" : "Guardar borrador"}
          </button>
          <button
            onClick={() => setShowModal(true)}
            style={{
              flex: 1, padding: "14px 16px", background: P.accent, color: "#FFFFFF",
              border: "none", borderRadius: 12, fontFamily: fontHeading, fontSize: 14, fontWeight: 700,
              cursor: "pointer", boxShadow: "0 4px 16px rgba(166,124,82,.3)",
              transition: "all .15s ease",
            }}
          >
            {editQuote ? (editQuote.status === "listo" ? "Guardar cambios" : "Finalizar cotización") : "Generar cotización"}
          </button>
        </div>
      </div>

      <SaveQuoteModal open={showDraftModal} onClose={() => setShowDraftModal(false)} onSave={handleSaveDraft} saving={saving} draft defaultClient={editQuote?.client} />
      <SaveQuoteModal open={showModal} onClose={() => setShowModal(false)} onSave={handleSaveQuote} saving={saving} defaultClient={editQuote?.client} />
    </div>
  );
}

function CalcCasa({ editQuote }) {
  const navigate = useNavigate();
  const { uf: liveUf } = useUf();
  const [mt2, setMt2] = useState(70);
  const [ufVenta, setUfVenta] = useState(17);
  const [ufCosto, setUfCosto] = useState(13);
  const [valorUf, setValorUf] = useState(C.uf);
  const [dormitorios, setDormitorios] = useState(3);
  const [banos, setBanos] = useState(2);
  const [ancho, setAnchoRaw] = useState(5);
  const [largo, setLargoRaw] = useState(14);

  const handleAncho = (v) => { setAnchoRaw(v); setMt2(Math.round(v * largo)); };
  const handleLargo = (v) => { setLargoRaw(v); setMt2(Math.round(ancho * v)); };
  const handleMt2 = (v) => { setMt2(v); if (ancho > 0) setLargoRaw(+(v / ancho).toFixed(1)); };
  const [precioOferta, setPrecioOferta] = useState(46990000);
  const [viaticos, setViaticos] = useState(0);
  const [selectedComuna, setSelectedComuna] = useState(null);
  const [extras, setExtras] = useState(() =>
    EXTRAS.reduce((acc, ex) => ({ ...acc, [ex.id]: { on: false, qty: ex.defaultQty, price: ex.defaultPrice } }), {})
  );
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => { setValorUf(liveUf); }, [liveUf]);

  useEffect(() => {
    if (!editQuote?.casa) return;
    const c = editQuote.casa;
    setMt2(editQuote.mt2 ?? 70);
    setAnchoRaw(c.ancho ?? 5); setLargoRaw(c.largo ?? 14);
    setDormitorios(c.dormitorios ?? 3); setBanos(c.banos ?? 2);
    setUfVenta(c.ufVenta ?? 17); setUfCosto(c.ufCosto ?? 13);
    setPrecioOferta(c.precioOferta ?? editQuote.totals?.precio ?? 46990000);
    setViaticos(c.viaticos ?? 0);
    setSelectedComuna(editQuote.comuna || null);
    setExtras(() => {
      const base = EXTRAS.reduce((acc, ex) => ({ ...acc, [ex.id]: { on: false, qty: ex.defaultQty, price: ex.defaultPrice } }), {});
      Object.entries(editQuote.extras || {}).forEach(([id, v]) => { if (base[id]) base[id] = { on: true, qty: v.qty, price: v.price }; });
      return base;
    });
  }, [editQuote]);

  const toggleExtra = (id) => setExtras((prev) => ({ ...prev, [id]: { ...prev[id], on: !prev[id].on } }));
  const setExtraQty = (id, qty) => setExtras((prev) => ({ ...prev, [id]: { ...prev[id], qty } }));
  const setExtraPrice = (id, price) => setExtras((prev) => ({ ...prev, [id]: { ...prev[id], price } }));

  const calc = useMemo(() => {
    const ufTotalVenta = ufVenta * mt2;
    const ufTotalCosto = ufCosto * mt2;
    const ventaClp = ufTotalVenta * valorUf;
    const costoClp = ufTotalCosto * valorUf;
    const gananciaClp = precioOferta - costoClp;
    const margen = precioOferta > 0 ? (gananciaClp / precioOferta) * 100 : 0;
    const cExtras = Object.entries(extras).reduce((sum, [, ex]) => sum + (ex.on ? ex.qty * ex.price : 0), 0);
    const transComuna = selectedComuna ? selectedComuna.transporte : 0;
    const totalLog = transComuna;
    return { ufTotalVenta, ufTotalCosto, ventaClp, costoClp, gananciaClp, margen, cExtras, transComuna, totalLog };
  }, [mt2, ufVenta, ufCosto, valorUf, precioOferta, extras, selectedComuna]);

  const handleSaveQuote = (clientInfo) => {
    setSaving(true);
    const dims = `${ancho} x ${largo} mt`;
    const prog = `${dormitorios} dormitorio${dormitorios > 1 ? "s" : ""}, ${banos} baño${banos > 1 ? "s" : ""}, living-comedor-cocina`;
    const quote = {
      // Al editar se conserva la misma cotización (id, número, contrato, plano y textos editados en el presupuesto).
      ...(editQuote || {}),
      id: editQuote?.id || genId(),
      quoteNumber: editQuote?.quoteNumber || storage.nextNumber(),
      createdAt: editQuote?.createdAt || Date.now(),
      updatedAt: Date.now(),
      status: "listo",
      client: clientInfo,
      quoteType: "casa",
      modelName: `Casa de ${mt2} metros cuadrados`,
      headerText: `Valor establecido "llave en mano" de ${ufVenta} UF por metro cuadrado. UF al día: ${fmt(valorUf)}`,
      validez: editQuote?.validez || DEFAULT_VALIDEZ,
      terms: editQuote?.terms || [...DEFAULT_TERMS_CASA],
      ufM2: undefined,
      // El precio o los m² pueden cambiar: el contrato se regenera con los datos nuevos.
      contratoEditado: undefined,
      totalModulos: 0, mt2,
      casa: { dims, prog, ancho, largo, dormitorios, banos, ufVenta, ufCosto, valorUf, precioOferta, viaticos },
      items: {},
      extras: Object.fromEntries(Object.entries(extras).filter(([, v]) => v.on).map(([k, v]) => [k, { qty: v.qty, price: v.price }])),
      comuna: selectedComuna,
      totals: {
        costoTotal: calc.costoClp, precio: precioOferta, ganancia: calc.gananciaClp, margen: calc.margen,
        totalLog: calc.totalLog, breakdown: { viaticos },
      },
    };
    const ok = storage.save(quote);
    setSaving(false);
    if (ok) { setShowModal(false); navigate(`/cotizacion/${quote.id}`); }
    else alert("Error al guardar.");
  };

  return (
    <div>
      <Section title="Parámetros de la casa">
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ flex: 1 }}><NumInput label="Ancho (mt)" value={ancho} onChange={handleAncho} min={3} max={20} step={0.5} /></div>
          <div style={{ flex: 1 }}><NumInput label="Largo (mt)" value={largo} onChange={handleLargo} min={5} max={40} step={0.5} /></div>
        </div>
        <NumInput label="Superficie total" value={mt2} onChange={handleMt2} suffix="m²" min={30} max={500} />
        <MoneyInput label="Valor UF del día" value={valorUf} onChange={setValorUf} note="Se actualiza automáticamente" />
      </Section>

      <Section title="Programa">
        <NumInput label="Dormitorios" value={dormitorios} onChange={setDormitorios} min={1} max={6} />
        <NumInput label="Baños" value={banos} onChange={setBanos} min={1} max={4} />
        <div style={{ fontSize: 12, color: P.textDim, fontFamily: font, marginTop: 4 }}>
          {dormitorios} dormitorio{dormitorios > 1 ? "s" : ""}, {banos} baño{banos > 1 ? "s" : ""}, living-comedor-cocina
        </div>
      </Section>

      <Section title="Costo fábrica vs. precio venta">
        <NumInput label="Costo fabricación (UF/m²)" value={ufCosto} onChange={setUfCosto} suffix="UF/m²" min={1} max={50} step={0.5} note="Lo que cuesta fabricar" />
        <NumInput label="Precio venta (UF/m²)" value={ufVenta} onChange={setUfVenta} suffix="UF/m²" min={1} max={50} step={0.5} note="Referencia UF por m²" />
        <div style={{ display: "flex", gap: 16, marginTop: 10 }}>
          <div style={{ background: P.cardAlt, borderRadius: 8, padding: "8px 14px", flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 10, color: P.textDim, fontFamily: font }}>Diferencia</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: P.accent, fontFamily: font }}>{(ufVenta - ufCosto).toFixed(1)} UF/m²</div>
          </div>
          <div style={{ background: P.cardAlt, borderRadius: 8, padding: "8px 14px", flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 10, color: P.textDim, fontFamily: font }}>Margen</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: calc.margen >= 18 ? P.accent : P.warn, fontFamily: font }}>{calc.margen.toFixed(1)}%</div>
          </div>
        </div>
      </Section>

      <Section title="Precio oferta">
        <MoneyInput label="Precio oferta al cliente (neto + IVA)" value={precioOferta} onChange={setPrecioOferta} />
        <div style={{ background: P.cardAlt, borderRadius: 8, padding: "10px 14px", marginTop: 4 }}>
          <Line label="Precio lista UF" value={calc.ventaClp} dim />
          <Line label="Precio oferta" value={precioOferta} bold />
        </div>
      </Section>

      <Section title="Adicionales proyecto">
        {EXTRAS.map((ex) => {
          const s = extras[ex.id] || { on: false, qty: ex.defaultQty, price: ex.defaultPrice };
          return (
            <div key={ex.id}>
              <Toggle label={ex.label} checked={s.on} onChange={() => toggleExtra(ex.id)} />
              {s.on && (
                <div style={{ paddingLeft: 12, borderLeft: `2px solid ${P.accent}`, marginBottom: 8, marginTop: 4 }}>
                  <NumInput label={`Cantidad (${ex.unit})`} value={s.qty} onChange={(v) => setExtraQty(ex.id, v)} min={1} max={999} />
                  <MoneyInput label={`Precio ${ex.priceLabel}`} value={s.price} onChange={(v) => setExtraPrice(ex.id, v)} />
                  <div style={{ fontSize: 12, color: P.textDim, fontFamily: font, textAlign: "right", marginTop: -8, marginBottom: 4 }}>
                    Subtotal: {fmt(s.qty * s.price)}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </Section>

      <Section title="Viáticos y transporte">
        <MoneyInput label="Viáticos base" value={viaticos} onChange={setViaticos} note="Costo de viáticos del equipo" />
      </Section>

      <Section title="Logística por comuna" borderColor={P.info}>
        <ComunaSearch selected={selectedComuna} onSelect={setSelectedComuna} />
        {selectedComuna ? (
          <div style={{ background: P.cardAlt, borderRadius: 8, padding: "12px 14px", marginTop: 4 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: P.text, fontFamily: font, marginBottom: 8 }}>
              {selectedComuna.nombre} — {selectedComuna.region}
            </div>
            <Line label="Distancia" value={`${fmtNum(selectedComuna.km)} km`} />
            <Line label="Valor transporte" value={selectedComuna.transporte} />
            <Line label="Valor Maripi" value={selectedComuna.maripi} />
            <Divider />
            <Line label="Total logística comuna" value={calc.totalLog} bold accent />
          </div>
        ) : (
          <div style={{ fontSize: 12, color: P.textDim, fontFamily: font, textAlign: "center", padding: "8px 0" }}>
            Selecciona una comuna para ver costos de logística
          </div>
        )}
      </Section>

      <Section title="Resumen económico">
        <Line label={`Costo fábrica (${ufCosto} UF/m²)`} value={calc.costoClp} />
        {viaticos > 0 && <Line label="Viáticos base" value={viaticos} />}
        <Line label="Precio oferta" value={precioOferta} />
        <Divider />
        <Line label="Ganancia módulo" value={calc.gananciaClp} bold accent={calc.gananciaClp > 0} warn={calc.gananciaClp <= 0} />
        <Line label="Margen" value={`${calc.margen.toFixed(1)}%`} accent={calc.margen >= 18} warn={calc.margen < 18} />
        {calc.cExtras > 0 && (
          <>
            <Divider />
            <Line label="Total adicionales proyecto (aparte)" value={calc.cExtras} dim />
          </>
        )}
        {calc.totalLog > 0 && (
          <>
            <Divider />
            <Line label="Total logística comuna (aparte)" value={calc.totalLog} dim />
          </>
        )}
      </Section>

      <div style={{ position: "sticky", bottom: 0, marginTop: 20, padding: "12px 0", background: `linear-gradient(to top, ${P.bg} 60%, transparent)` }}>
        <button
          onClick={() => setShowModal(true)}
          style={{
            width: "100%", padding: "16px 20px", background: P.accent, color: "#FFFFFF",
            border: "none", borderRadius: 12, fontFamily: fontHeading, fontSize: 15, fontWeight: 700,
            cursor: "pointer", boxShadow: "0 4px 16px rgba(166,124,82,.3)",
            transition: "all .15s ease",
          }}
        >
          {editQuote ? "Guardar cambios" : "Generar cotización casa"}
        </button>
      </div>

      <SaveQuoteModal open={showModal} onClose={() => setShowModal(false)} onSave={handleSaveQuote} saving={saving} defaultClient={editQuote?.client} />
    </div>
  );
}

// Presupuesto sin módulos: terrazas, empalmes y otros proyectos adicionales, partida por partida.
function CalcAdicionales({ editQuote }) {
  const navigate = useNavigate();
  const vacio = () => ({ nombre: "", cantidad: 1, unidad: "un", precioUnit: 0 });
  // La terraza se calcula aparte (costo Maripi por m² + margen), por eso no va en el catálogo de esta pestaña.
  const CATALOGO = EXTRAS.filter((ex) => ex.id !== "terraza");
  const catalogoBase = () => CATALOGO.reduce((acc, ex) => ({ ...acc, [ex.id]: { on: false, qty: ex.defaultQty, price: ex.defaultPrice } }), {});
  const TERRAZA_DEF = { on: false, nombre: "Terraza", mt2: 42, costoMt2: C.terrazaMt2, ventaMt2: C.terrazaVentaMt2, viaticos: 0 };
  const [nombre, setNombre] = useState("Proyectos adicionales");
  const [selectedComuna, setSelectedComuna] = useState(null);
  const [terr, setTerr] = useState(TERRAZA_DEF);
  const [extras, setExtras] = useState(catalogoBase);
  const [otras, setOtras] = useState([vacio()]);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editQuote) return;
    setNombre(editQuote.modelName || "Proyectos adicionales");
    setSelectedComuna(editQuote.comuna || null);
    // Terrazas guardadas con margen % (antes): se convierte a precio de venta por m².
    const t = editQuote.terraza;
    setTerr(t ? { ...TERRAZA_DEF, ...t, ventaMt2: t.ventaMt2 ?? Math.round(t.costoMt2 * (1 + (t.margen ?? 0) / 100)) } : TERRAZA_DEF);
    const base = catalogoBase();
    const libres = [];
    (editQuote.partidas || []).forEach((p) => {
      if (p.tipo === "terraza") return;
      if (p.extraId && base[p.extraId]) base[p.extraId] = { on: true, qty: p.cantidad, price: p.precioUnit };
      else libres.push({ nombre: p.nombre, cantidad: p.cantidad, unidad: p.unidad, precioUnit: p.precioUnit });
    });
    setExtras(base);
    setOtras(libres.length ? libres : [vacio()]);
  }, [editQuote]);

  const pvMt2 = terr.ventaMt2;
  const terrMargen = pvMt2 > 0 ? ((pvMt2 - terr.costoMt2) / pvMt2) * 100 : 0;
  const terrCosto = terr.on ? terr.costoMt2 * terr.mt2 + terr.viaticos : 0;
  const terrVenta = terr.on ? pvMt2 * terr.mt2 : 0;
  const setT = (campo, v) => setTerr((prev) => ({ ...prev, [campo]: v }));

  const partidas = [
    ...(terr.on && terr.mt2 > 0 ? [{ tipo: "terraza", nombre: terr.nombre.trim() || "Terraza", cantidad: terr.mt2, unidad: "m²", precioUnit: pvMt2 }] : []),
    ...CATALOGO.filter((ex) => extras[ex.id]?.on).map((ex) => ({
      extraId: ex.id, nombre: ex.label, cantidad: extras[ex.id].qty, unidad: ex.unit, precioUnit: extras[ex.id].price,
    })),
    ...otras.filter((o) => o.nombre.trim() && o.cantidad > 0).map((o) => ({ ...o, nombre: o.nombre.trim() })),
  ];
  const total = partidas.reduce((s, p) => s + Math.round(p.cantidad * p.precioUnit), 0);

  const setOtra = (i, campo, v) => setOtras((prev) => prev.map((o, j) => (j === i ? { ...o, [campo]: v } : o)));

  const handleSave = (clientInfo) => {
    setSaving(true);
    const quote = {
      ...(editQuote || {}),
      id: editQuote?.id || genId(),
      quoteNumber: editQuote?.quoteNumber || storage.nextNumber(),
      createdAt: editQuote?.createdAt || Date.now(),
      updatedAt: Date.now(),
      status: "listo",
      client: clientInfo,
      quoteType: "adicionales",
      modelName: nombre.trim() || "Proyectos adicionales",
      validez: editQuote?.validez || DEFAULT_VALIDEZ,
      terms: editQuote?.terms || [...DEFAULT_TERMS_ADIC],
      totalModulos: 0, mt2: 0, items: {}, extras: {}, customExtras: [],
      partidas,
      terraza: terr.on ? terr : undefined,
      comuna: selectedComuna,
      contratoEditado: undefined,
      // Solo la terraza tiene costo conocido (Maripi); el resto de las partidas no tiene costo cargado.
      totals: { costoTotal: terrCosto, precio: total, ganancia: terr.on ? terrVenta - terrCosto : 0, margen: 0, totalLog: 0, breakdown: {} },
    };
    const ok = storage.save(quote);
    setSaving(false);
    if (ok) { setShowModal(false); navigate(`/cotizacion/${quote.id}`); }
    else alert("Error al guardar.");
  };

  const inputStyle = { width: "100%", padding: "8px 10px", fontSize: 13, fontFamily: font, border: `1px solid ${P.border}`, borderRadius: 8, background: P.inputBg, color: P.text, boxSizing: "border-box" };

  return (
    <div>
      <Section title="Proyecto">
        <TextInput label="Nombre del proyecto" value={nombre} onChange={setNombre} placeholder="Ej: Terraza y empalme eléctrico" note="Aparece como título del presupuesto" />
        <ComunaSearch selected={selectedComuna} onSelect={setSelectedComuna} />
        <div style={{ fontSize: 11, color: P.textDim, fontFamily: font, marginTop: -6 }}>La comuna se usa solo como ubicación del proyecto.</div>
      </Section>

      <Section title="Terraza">
        <Toggle label="Incluir terraza" checked={terr.on} onChange={(v) => setT("on", v)} />
        {terr.on && (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: P.textMuted, fontFamily: font, marginBottom: 4 }}>Descripción (aparece en el presupuesto)</div>
            <textarea
              value={terr.nombre}
              onChange={(e) => setT("nombre", e.target.value)}
              rows={3}
              placeholder="Ej: Terraza de madera impregnada, con baranda y escalera de acceso"
              style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5, marginBottom: 12 }}
            />
            <NumInput label="Metros cuadrados" value={terr.mt2} onChange={(v) => setT("mt2", v)} suffix="m²" min={1} max={500} />
            <MoneyInput label="Costo fabricación por m²" value={terr.costoMt2} onChange={(v) => setT("costoMt2", v)} suffix="CLP/m²" />
            <MoneyInput label="Precio venta por m²" value={terr.ventaMt2} onChange={(v) => setT("ventaMt2", v)} suffix="CLP/m²" />
            <MoneyInput label="Viáticos (costo interno)" value={terr.viaticos} onChange={(v) => setT("viaticos", v)} note="Costo del equipo, no se cobra aparte" />
            <div style={{ background: P.cardAlt, borderRadius: 8, padding: "8px 14px" }}>
              <Line label={`Venta terraza (${terr.mt2} m² × ${fmt(pvMt2)})`} value={terrVenta} bold />
              <Divider />
              <Line label={`Costo fabricación (${terr.mt2} m² × ${fmt(terr.costoMt2)})`} value={terr.costoMt2 * terr.mt2} dim />
              {terr.viaticos > 0 && <Line label="Viáticos" value={terr.viaticos} dim />}
              <Line label="Ganancia HOMYNEST" value={terrVenta - terrCosto} accent />
              <Line label="Margen sobre la venta (por m²)" value={`${terrMargen.toFixed(1)}%`} />
              <div style={{ fontSize: 11, color: P.textDim, fontFamily: font }}>Costo, margen y ganancia son internos: el cliente solo ve la venta.</div>
            </div>
          </div>
        )}
      </Section>

      <Section title="Partidas del catálogo">
        {CATALOGO.map((ex) => {
          const s = extras[ex.id];
          return (
            <div key={ex.id}>
              <Toggle label={ex.label} checked={s.on} onChange={() => setExtras((prev) => ({ ...prev, [ex.id]: { ...prev[ex.id], on: !prev[ex.id].on } }))} />
              {s.on && (
                <div style={{ paddingLeft: 12, borderLeft: `2px solid ${P.accent}`, marginBottom: 8, marginTop: 4 }}>
                  <NumInput label={`Cantidad (${ex.unit})`} value={s.qty} onChange={(v) => setExtras((prev) => ({ ...prev, [ex.id]: { ...prev[ex.id], qty: v } }))} min={1} max={9999} />
                  <MoneyInput label={`Precio ${ex.priceLabel}`} value={s.price} onChange={(v) => setExtras((prev) => ({ ...prev, [ex.id]: { ...prev[ex.id], price: v } }))} />
                  <div style={{ fontSize: 12, color: P.textDim, fontFamily: font, textAlign: "right", marginTop: -8, marginBottom: 4 }}>Subtotal: {fmt(s.qty * s.price)}</div>
                </div>
              )}
            </div>
          );
        })}
      </Section>

      <Section title="Otras partidas (empalmes, obras, etc.)">
        {otras.map((o, i) => (
          <div key={i} style={{ border: `1px solid ${P.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 10, background: P.bg }}>
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 8 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: P.textMuted, fontFamily: font, marginBottom: 4 }}>Descripción (puedes escribir varias líneas)</div>
                <textarea
                  value={o.nombre}
                  onChange={(e) => setOtra(i, "nombre", e.target.value)}
                  rows={3}
                  placeholder={"Ej: Empalme eléctrico: servicio de instalación de alimentador eléctrico.\nIncluye tablero, protecciones y conexión a la red."}
                  style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }}
                />
              </div>
              <button onClick={() => setOtras((prev) => (prev.length > 1 ? prev.filter((_, j) => j !== i) : [vacio()]))} title="Quitar" style={{ background: "transparent", border: "none", color: P.warn, fontSize: 18, fontWeight: 700, cursor: "pointer", padding: "4px 6px", marginTop: 18 }}>×</button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: P.textMuted, fontFamily: font, marginBottom: 4 }}>Cantidad</div>
                <input type="number" min={0} step="any" value={o.cantidad} onChange={(e) => setOtra(i, "cantidad", Number(e.target.value))} style={inputStyle} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: P.textMuted, fontFamily: font, marginBottom: 4 }}>Unidad</div>
                <input value={o.unidad} onChange={(e) => setOtra(i, "unidad", e.target.value)} placeholder="un, m², ml, gl" style={inputStyle} />
              </div>
              <div style={{ flex: 2 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: P.textMuted, fontFamily: font, marginBottom: 4 }}>Precio unitario (neto)</div>
                <input
                  inputMode="numeric"
                  value={o.precioUnit ? Math.round(o.precioUnit).toLocaleString("es-CL") : ""}
                  onChange={(e) => setOtra(i, "precioUnit", parseInt(e.target.value.replace(/\D/g, ""), 10) || 0)}
                  placeholder="0"
                  style={{ ...inputStyle, textAlign: "right", fontWeight: 600 }}
                />
              </div>
            </div>
            <div style={{ fontSize: 12, color: P.textDim, fontFamily: font, textAlign: "right", marginTop: 6 }}>Subtotal: {fmt((o.cantidad || 0) * (o.precioUnit || 0))}</div>
          </div>
        ))}
        <button
          onClick={() => setOtras((prev) => [...prev, vacio()])}
          style={{ width: "100%", padding: "8px 0", background: "transparent", border: `1px dashed ${P.accent}`, borderRadius: 8, color: P.accent, fontFamily: font, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
        >
          + Agregar partida
        </button>
      </Section>

      <Section title="Resumen">
        {partidas.length === 0 && <div style={{ fontSize: 12, color: P.textDim, fontFamily: font, textAlign: "center", padding: "6px 0" }}>Agrega al menos una partida.</div>}
        {partidas.map((p, i) => (
          <Line key={i} label={`${p.nombre.split("\n")[0]} (${String(p.cantidad).replace(".", ",")} ${p.unidad})`} value={Math.round(p.cantidad * p.precioUnit)} />
        ))}
        <Divider />
        <Line label="Total presupuesto (neto + IVA)" value={total} bold accent />
      </Section>

      <div style={{ position: "sticky", bottom: 0, marginTop: 20, padding: "12px 0", background: `linear-gradient(to top, ${P.bg} 60%, transparent)` }}>
        <button
          onClick={() => (partidas.length ? setShowModal(true) : alert("Agrega al menos una partida con descripción y cantidad."))}
          style={{
            width: "100%", padding: "16px 20px", background: P.accent, color: "#FFFFFF", border: "none", borderRadius: 12,
            fontFamily: fontHeading, fontSize: 15, fontWeight: 700, cursor: "pointer", boxShadow: "0 4px 16px rgba(166,124,82,.3)",
          }}
        >
          {editQuote ? "Guardar cambios" : "Generar presupuesto"}
        </button>
      </div>

      <SaveQuoteModal open={showModal} onClose={() => setShowModal(false)} onSave={handleSave} saving={saving} defaultClient={editQuote?.client} />
    </div>
  );
}

function ProyectosPorCerrarButton() {
  const navigate = useNavigate();
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!projectsKey.get()) return;
    projectsApi.list()
      .then((d) => setCount((d.projects || []).filter((p) => (p.status || "por_cerrar") === "por_cerrar").length))
      .catch(() => {});
  }, []);
  return (
    <button
      onClick={() => navigate("/proyectos")}
      style={{
        width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
        background: "#2A4A47", color: "#fff", border: "none", borderRadius: 12, padding: "14px 16px",
        marginBottom: 16, cursor: "pointer", fontFamily: fontHeading, boxShadow: P.shadowMd,
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, fontWeight: 700 }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </svg>
        Proyectos por cerrar
      </span>
      <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontFamily: font }}>
        {count !== null && <span style={{ background: "#5AC57E", color: "#1A1A1A", fontWeight: 800, borderRadius: 10, padding: "2px 9px" }}>{count}</span>}
        →
      </span>
    </button>
  );
}

export default function CalculatorPage() {
  const { id: editId } = useParams();
  const [editQuote, setEditQuote] = useState(null);
  const [tab, setTab] = useState("modulos");

  useEffect(() => {
    if (editId) {
      const q = storage.get(editId);
      if (q) {
        setEditQuote(q);
        if (q.quoteType === "casa") setTab("casa");
        else if (q.quoteType === "adicionales") setTab("adicionales");
        else setTab("modulos");
      }
    } else {
      setEditQuote(null);
    }
  }, [editId]);

  const tabs = [
    { key: "modulos", label: "Módulos" },
    { key: "casa", label: "Casa Prefab." },
    { key: "adicionales", label: "Adicionales" },
  ];
  return (
    <>
      {editQuote && (
        <div style={{
          background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10,
          padding: "10px 14px", marginBottom: 14, fontSize: 13, fontFamily: font, color: "#92400E",
        }}>
          Editando: <strong>{editQuote.client?.name || "Sin nombre"}</strong> — {editQuote.modelName}
        </div>
      )}
      {!editId && <ProyectosPorCerrarButton />}
      {!editId && <Tabs active={tab} onChange={setTab} items={tabs} />}
      {tab === "modulos" && <CalcModulos editQuote={editQuote} />}
      {tab === "casa" && <CalcCasa editQuote={editQuote?.quoteType === "casa" ? editQuote : null} />}
      {tab === "adicionales" && <CalcAdicionales editQuote={editQuote?.quoteType === "adicionales" ? editQuote : null} />}
    </>
  );
}
