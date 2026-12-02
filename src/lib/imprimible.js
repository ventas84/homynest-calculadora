// Versión para imprimir de un presupuesto: sin fotos y con tonos suaves (ahorra tinta y se lee bien en papel).
// No altera el texto: el bloque homynest-datos y la lectura del documento siguen funcionando igual.
const CSS = `<style id="hn-imprimible">
body{background:#fff!important;padding:0!important}
.container,.contract-section{box-shadow:none!important}
.green-header{background:#fff!important;color:#333!important;border-bottom:2px solid #DDD6C8;padding-bottom:20px!important}
.green-header svg{fill:#5C6B68!important}
.header-divider{background:#DDD6C8!important}
.price-line,.green-bar{background:#DDD6C8!important}
.extras-box,.logistics-box,.notes-box,.bank-info{background:#fff!important}
.extras-box{border-color:#E6D9B8!important}
.logistics-box{border-color:#C9D3D1!important}
.notes-box{border-left-color:#C9D3D1!important}
.section-title{color:#5C6B68!important}
.reveal{opacity:1!important;transform:none!important}
</style>`;

export function versionImprimible(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll(".hero, img, video, picture").forEach((el) => el.remove());
  doc.getElementById("hn-imprimible")?.remove();
  doc.head.insertAdjacentHTML("beforeend", CSS);
  return "<!DOCTYPE html>\n" + doc.documentElement.outerHTML;
}

// Imprime un HTML sin mostrarlo, desde un iframe temporal.
export function imprimirHTML(html) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;left:-9999px";
  frame.srcdoc = html;
  frame.onload = () => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  };
  document.body.appendChild(frame);
}
