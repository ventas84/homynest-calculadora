import { SHEETS_WEBHOOK } from "../data/constants";

const PREFIX = "quote:";
const COUNTER_KEY = "quote_counter";

function sendToSheet(quote) {
  if (!SHEETS_WEBHOOK) return;
  const { terms, headerText, validez, contratoEditado, ...data } = quote;
  fetch(SHEETS_WEBHOOK, {
    method: "POST",
    body: JSON.stringify(data),
  }).catch(() => {});
}

export const storage = {
  save(quote) {
    try {
      localStorage.setItem(PREFIX + quote.id, JSON.stringify(quote));
      if (quote.status !== "borrador") sendToSheet(quote);
      return true;
    } catch (e) {
      console.error("storage.save:", e);
      return false;
    }
  },

  get(id) {
    try {
      const raw = localStorage.getItem(PREFIX + id);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  list() {
    try {
      const items = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key.startsWith(PREFIX)) {
          try {
            items.push(JSON.parse(localStorage.getItem(key)));
          } catch {}
        }
      }
      return items.sort((a, b) => b.createdAt - a.createdAt);
    } catch {
      return [];
    }
  },

  nextNumber() {
    try {
      const current = parseInt(localStorage.getItem(COUNTER_KEY)) || 999;
      const next = current + 1;
      localStorage.setItem(COUNTER_KEY, String(next));
      return next;
    } catch {
      return 1000;
    }
  },

  del(id) {
    try {
      localStorage.removeItem(PREFIX + id);
      return true;
    } catch {
      return false;
    }
  },
};

export const cloudStorage = {
  async saveQuote(quote, contractData, htmlBase64) {
    if (!SHEETS_WEBHOOK) return null;
    try {
      // Apps Script guarda el JSON en PropertiesService (máx. ~9 KB por valor): se omiten imágenes y el contrato editado.
      const { terms, headerText, validez, customPlano, customGaleria, contratoEditado, ...cleanQuote } = quote;
      const res = await fetch(SHEETS_WEBHOOK, {
        method: "POST",
        body: JSON.stringify({
          action: "saveQuote",
          quoteId: quote.id,
          quoteJson: JSON.stringify(cleanQuote),
          contractJson: JSON.stringify(contractData || {}),
          htmlFile: htmlBase64 || "",
          estado: "enviado",
        }),
      });
      return await res.json();
    } catch (e) {
      console.error("cloudStorage.saveQuote:", e);
      return null;
    }
  },

  async listQuotes() {
    if (!SHEETS_WEBHOOK) return [];
    try {
      const res = await fetch(SHEETS_WEBHOOK + "?action=listQuotes");
      const data = await res.json();
      return data.quotes || [];
    } catch (e) {
      console.error("cloudStorage.listQuotes:", e);
      return [];
    }
  },

  async getQuote(quoteId) {
    if (!SHEETS_WEBHOOK) return null;
    try {
      const res = await fetch(SHEETS_WEBHOOK + "?action=getQuote&quoteId=" + encodeURIComponent(quoteId));
      const data = await res.json();
      if (data.status === "ok") return data;
      return null;
    } catch (e) {
      console.error("cloudStorage.getQuote:", e);
      return null;
    }
  },

  async deleteQuote(quoteId) {
    if (!SHEETS_WEBHOOK) return false;
    try {
      const res = await fetch(SHEETS_WEBHOOK, {
        method: "POST",
        body: JSON.stringify({ action: "deleteQuote", quoteId }),
      });
      const data = await res.json();
      return data.status === "ok";
    } catch (e) {
      console.error("cloudStorage.deleteQuote:", e);
      return false;
    }
  },
};
