export const fmt = (n) => "$" + Math.round(n).toLocaleString("es-CL");
export const fmtNum = (n) => Math.round(n).toLocaleString("es-CL");
export const fmtDate = (ts) =>
  new Date(ts).toLocaleDateString("es-CL", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
export const genId = () =>
  Date.now().toString(36).toUpperCase() +
  Math.random().toString(36).slice(2, 5).toUpperCase();

export const SHEETS_WEBHOOK = "https://script.google.com/macros/s/AKfycbwaYMwgCyDym1x0Lxd8XBGI_bnzG42t9xLgmL1EqmLM2WcpNRpBfA2WPeZKLdjoEega/exec";

export const C = {
  m3x6bc: 8800000,
  m3x6b: 8645000,
  m3x6v: 7415000,
  m35x7bc: 11760000,
  m35x7b: 11000000,
  m35x7v: 10300000,
  m3x75bc: 10800000,
  m3x10bc: 14700000,
  m3x15bc: 22275000,
  add50: 750000,
  estructVent: 800000,
  descMuroVent: 300000,
  cocina: 380000,
  bano: 100000,
  vent36: 1800000,
  vent54: 2200000,
  hoja: 400000,
  apoyo: 180000,
  viaticos: 300000,
  descPuerta: 180000, // descuento a Maripi por módulo: la puerta de acceso no la pone él
  izajeFijo: 300000,  // izaje con camión pluma, fijo por proyecto
  terrazaMt2: 80000,       // costo fabricación terraza por m²
  terrazaVentaMt2: 100000, // precio de venta terraza por m²
  casaUf: 18,
  modUf: 17,
  uf: 40859,
};

export const PRESETS = [
  {
    id: "m18",
    label: "18 m²",
    sub: "3×6",
    v: {
      m3x6bc: 1, m3x6b: 0, m3x6v: 0, m35x7bc: 0, m35x7b: 0, m35x7v: 0,
      m3x75bc: 0, m3x10bc: 0, m3x15bc: 0,
      cant50: 0, val50: 750000, inclEstruct: false, valEstruct: 800000, inclDescMuro: false, valDescMuro: 300000,
      inclCocina: true, valCocina: 380000, banos: 1, valBano: 100000,
      inclVent: true, valVent: 1300000, inclHoja: true, valHoja: 300000,
      inclApoyos: true, valApoyo: 180000, cantApoyos: 1, viaticos: 300000,
      precio: 13500000,
    },
  },
  {
    id: "m22",
    label: "22,5 m²",
    sub: "3×7,5",
    v: {
      m3x6bc: 0, m3x6b: 0, m3x6v: 0, m35x7bc: 0, m35x7b: 0, m35x7v: 0,
      m3x75bc: 1, m3x10bc: 0, m3x15bc: 0,
      cant50: 0, val50: 750000, inclEstruct: false, valEstruct: 800000, inclDescMuro: false, valDescMuro: 300000,
      inclCocina: true, valCocina: 380000, banos: 1, valBano: 100000,
      inclVent: true, valVent: 1300000, inclHoja: true, valHoja: 300000,
      inclApoyos: true, valApoyo: 180000, cantApoyos: 1, viaticos: 300000,
      precio: 16000000,
    },
  },
  {
    id: "m24",
    label: "24,5 m²",
    sub: "3,5×7",
    v: {
      m3x6bc: 0, m3x6b: 0, m3x6v: 0, m35x7bc: 1, m35x7b: 0, m35x7v: 0,
      m3x75bc: 0, m3x10bc: 0, m3x15bc: 0,
      cant50: 0, val50: 750000, inclEstruct: false, valEstruct: 800000, inclDescMuro: false, valDescMuro: 300000,
      inclCocina: true, valCocina: 380000, banos: 1, valBano: 100000,
      inclVent: true, valVent: 1300000, inclHoja: true, valHoja: 300000,
      inclApoyos: true, valApoyo: 180000, cantApoyos: 1, viaticos: 300000,
      precio: 17000000,
    },
  },
  {
    id: "m30",
    label: "30 m²",
    sub: "3×10",
    v: {
      m3x6bc: 0, m3x6b: 0, m3x6v: 0, m35x7bc: 0, m35x7b: 0, m35x7v: 0,
      m3x75bc: 0, m3x10bc: 1, m3x15bc: 0,
      cant50: 0, val50: 750000, inclEstruct: false, valEstruct: 800000, inclDescMuro: false, valDescMuro: 300000,
      inclCocina: true, valCocina: 380000, banos: 1, valBano: 100000,
      inclVent: true, valVent: 1800000, inclHoja: true, valHoja: 400000,
      inclApoyos: true, valApoyo: 180000, cantApoyos: 2, viaticos: 300000,
      precio: 21500000,
    },
  },
  {
    id: "m36",
    label: "36 m²",
    sub: "2 mód · 3×12",
    v: {
      m3x6bc: 1, m3x6b: 0, m3x6v: 1, m35x7bc: 0, m35x7b: 0, m35x7v: 0,
      m3x75bc: 0, m3x10bc: 0, m3x15bc: 0,
      cant50: 0, val50: 750000, inclEstruct: false, valEstruct: 800000, inclDescMuro: false, valDescMuro: 300000,
      inclCocina: true, valCocina: 380000, banos: 1, valBano: 100000,
      inclVent: true, valVent: 1800000, inclHoja: true, valHoja: 400000,
      inclApoyos: true, valApoyo: 180000, cantApoyos: 2, viaticos: 300000,
      precio: 23450000,
    },
  },
  {
    id: "m45",
    label: "45 m²",
    sub: "3×15",
    v: {
      m3x6bc: 0, m3x6b: 0, m3x6v: 0, m35x7bc: 0, m35x7b: 0, m35x7v: 0,
      m3x75bc: 0, m3x10bc: 0, m3x15bc: 1,
      cant50: 0, val50: 750000, inclEstruct: false, valEstruct: 800000, inclDescMuro: false, valDescMuro: 300000,
      inclCocina: true, valCocina: 380000, banos: 1, valBano: 100000,
      inclVent: true, valVent: 2200000, inclHoja: true, valHoja: 400000,
      inclApoyos: true, valApoyo: 180000, cantApoyos: 2, viaticos: 300000,
      precio: 31000000,
    },
  },
  {
    id: "m49",
    label: "49 m²",
    sub: "2 mód · 3,5×14",
    v: {
      m3x6bc: 0, m3x6b: 0, m3x6v: 0, m35x7bc: 1, m35x7b: 0, m35x7v: 1,
      m3x75bc: 0, m3x10bc: 0, m3x15bc: 0,
      cant50: 0, val50: 750000, inclEstruct: true, valEstruct: 800000, inclDescMuro: false, valDescMuro: 300000,
      inclCocina: true, valCocina: 400000, banos: 1, valBano: 150000,
      inclVent: true, valVent: 2500000, inclHoja: true, valHoja: 400000,
      inclApoyos: true, valApoyo: 180000, cantApoyos: 2, viaticos: 300000,
      precio: 31000000,
    },
  },
  {
    id: "m54",
    label: "54 m²",
    sub: "3 mód · 3×18",
    v: {
      m3x6bc: 1, m3x6b: 1, m3x6v: 1, m35x7bc: 0, m35x7b: 0, m35x7v: 0,
      m3x75bc: 0, m3x10bc: 0, m3x15bc: 0,
      cant50: 0, val50: 750000, inclEstruct: false, valEstruct: 800000, inclDescMuro: false, valDescMuro: 300000,
      inclCocina: true, valCocina: 380000, banos: 2, valBano: 100000,
      inclVent: true, valVent: 2200000, inclHoja: true, valHoja: 400000,
      inclApoyos: true, valApoyo: 180000, cantApoyos: 3, viaticos: 300000,
      precio: 35000000,
    },
  },
];

export const EXTRAS = [
  { id: "aereo", label: "Muebles aéreos", unit: "ml", defaultQty: 3, defaultPrice: 200000, priceLabel: "por ml" },
  { id: "bodega", label: "Bodega", unit: "m²", defaultQty: 6, defaultPrice: 120000, priceLabel: "por m²" },
  { id: "terraza", label: "Terraza", unit: "m²", defaultQty: 42, defaultPrice: 102000, priceLabel: "por m²" },
  { id: "tinaja", label: "Tinaja", unit: "un", defaultQty: 1, defaultPrice: 1200000, priceLabel: "c/u" },
  { id: "duchaExt", label: "Ducha exterior", unit: "un", defaultQty: 1, defaultPrice: 450000, priceLabel: "c/u" },
  { id: "sauna", label: "Sauna", unit: "un", defaultQty: 1, defaultPrice: 3500000, priceLabel: "c/u" },
  { id: "quincho", label: "Quincho", unit: "m²", defaultQty: 20, defaultPrice: 180000, priceLabel: "por m²" },
  { id: "cierro", label: "Cierro perimetral", unit: "ml", defaultQty: 50, defaultPrice: 35000, priceLabel: "por ml" },
  { id: "fosa", label: "Kit de fosa de 2500 litros", unit: "un", defaultQty: 1, defaultPrice: 1500000, priceLabel: "c/u" },
  { id: "pisoVinilico", label: "Upgrade piso vinílico", unit: "m²", defaultQty: 36, defaultPrice: 14000, priceLabel: "por m²" },
  { id: "ventanasPVC", label: "Upgrade marcos ventanas PVC", unit: "un", defaultQty: 1, defaultPrice: 800000, priceLabel: "por proyecto" },
  { id: "extraAislacion", label: "Extra aislación", unit: "un", defaultQty: 1, defaultPrice: 300000, priceLabel: "por proyecto" },
  { id: "rootman", label: "Aislación ecológica Rootman", unit: "un", defaultQty: 1, defaultPrice: 800000, priceLabel: "por proyecto" },
  { id: "aleros", label: "Aleros", unit: "ml", defaultQty: 10, defaultPrice: 33000, priceLabel: "por ml" },
  { id: "techoTerraza", label: "Techo simple terraza", unit: "m²", defaultQty: 20, defaultPrice: 60000, priceLabel: "por m²" },
];

export const DEFAULT_TERMS = [
  'Se considera formato "llave en mano".',
  "El tiempo para la ejecución de la construcción es de 35 días hábiles.",
  "Incluye fundaciones de hormigón prefabricado sobre estructura de madera.",
  "No incluye provisión e instalación de fosa.",
  "Incluye mueble cocina con lavaplatos y cocina encimera de 2 platos.",
  "No incluye terraza.",
  "No considera ingreso municipal.",
  "No considera cálculo estructural.",
  "No considera pago de derechos municipales.",
  "No considera proyectos de especialidades (T1 — luz, TC6 — gas, factibilidad de Agua y Alcantarillado).",
  "Presupuesto considerado con envío e instalación para las regiones de la Araucanía y Los Ríos. En el rango fuera de esa zona se debe considerar un adicional por transporte y viáticos.",
];

export const DEFAULT_TERMS_CASA = [
  'Se considera formato "llave en mano"',
  "El tiempo para la ejecución de la construcción es de 90 días hábiles.",
  "Incluye fundaciones de hormigón prefabricado sobre estructura de madera según planos.",
  "Incluye provisión e instalación de kit de fosa 2500lt (para 8 personas).",
  "Incluye closets y mueble cocina (formato económico).",
  "Incluye calefont y regulador para entrada de Gas.",
  "No considera ingreso municipal.",
  "No considera cálculo estructural.",
  "No considera pago de derechos municipales.",
  "No considera proyectos de especialidades (T1 (luz), TC6 (gas), factibilidad de Agua y Alcantarillado).",
];

export const DEFAULT_TERMS_ADIC = [
  "Valores netos, no incluyen IVA.",
  "El plazo de ejecución se coordina según el calendario de obra.",
  "No considera permisos ni derechos municipales.",
  "No considera proyectos de especialidades ni trámites ante empresas de servicios, salvo que se indique en el detalle.",
  "Valores considerados para obras en las regiones de la Araucanía y Los Ríos. Fuera de esa zona se debe considerar un adicional por transporte y viáticos.",
];

export const DEFAULT_HEADER_TEXT =
  'Valor establecido "llave en mano" de 17 UF por metro cuadrado.';
export const DEFAULT_VALIDEZ = "6 meses";

export const P = {
  bg: "#F5F1E6",
  card: "#FFFCF5",
  cardAlt: "#ECE5D8",
  accent: "#A67C52",
  accentHover: "#8F6A44",
  primary: "#A67C52",
  primaryDark: "#5C4D3F",
  text: "#4A3F35",
  textMuted: "#7D6B56",
  textDim: "#A69580",
  border: "#DBD0BA",
  inputBg: "#FFFCF5",
  warn: "#B54A35",
  info: "#A67C52",
  success: "#16A34A",
  destructive: "#B54A35",
  ring: "#A67C52",
  shadow: "0 1px 3px rgba(74,63,53,.08), 0 1px 2px rgba(74,63,53,.04)",
  shadowMd: "0 4px 12px rgba(74,63,53,.08), 0 2px 4px rgba(74,63,53,.04)",
  shadowLg: "0 10px 24px rgba(74,63,53,.1), 0 4px 8px rgba(74,63,53,.05)",
};

export const B = {
  darkGreen: "#2A4A47",
  darkGreenAlt: "#1F3D3A",
  cream: "#F5F1E8",
  green: "#5AC57E",
  ink: "#1A1A1A",
  gray: "#666666",
  grayLight: "#999999",
  border: "#E5E5E5",
  bg: "#FFFFFF",
};

export const font = "'Open Sans',-apple-system,BlinkMacSystemFont,sans-serif";
export const fontHeading = "'Poppins','Open Sans',-apple-system,sans-serif";
