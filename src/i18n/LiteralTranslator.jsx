/* global WeakRef */
import { useEffect } from "react";
import i18n from "./index.js";
import { LITERALS_EN, LITERAL_PATTERNS_EN } from "./literalsEn.js";
import { isRetailBusiness, retailText } from "../lib/businessTerms.js";

// Red de seguridad del inglés: cuando el idioma es inglés, traduce los textos que
// están escritos fijos en español en las pantallas (mensajes, avisos y etiquetas)
// usando LITERALS_EN. Solo cambia el contenido de textos y algunos atributos
// (placeholder, title, aria-label); no toca la estructura que maneja React.
const ATTRS = ["placeholder", "title", "aria-label"];
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);

export function translateLiteral(text) {
    if (typeof text !== "string") return null;
    const trimmed = text.trim();
    if (trimmed.length < 3 && trimmed !== "No") return null;
    let out = Object.prototype.hasOwnProperty.call(LITERALS_EN, trimmed) ? LITERALS_EN[trimmed] : null;
    if (out === null) {
        for (const [re, rep] of LITERAL_PATTERNS_EN) {
            if (re.test(trimmed)) { out = trimmed.replace(re, rep); break; }
        }
    }
    if (out === null) return null;
    if (isRetailBusiness()) out = retailText(out, "en");
    // Conservar los espacios de alrededor (React separa textos con espacios).
    const lead = text.match(/^\s*/)[0];
    const trail = text.match(/\s*$/)[0];
    return lead + out + trail;
}

const isEnglish = () => String(i18n.resolvedLanguage || i18n.language || "es").toLowerCase().startsWith("en");

export default function LiteralTranslator() {
    useEffect(() => {
        if (typeof document === "undefined" || typeof MutationObserver === "undefined") return undefined;
        const originals = new WeakMap(); // nodo → texto original en español
        const touched = new Set();        // WeakRef de nodos cambiados, para restaurar
        let observer = null;

        // Guarda el texto original y el traducido. Si React cambia después el texto,
        // el original deja de valer y no se restaura.
        const remember = (node, key, value, translated) => {
            let rec = originals.get(node);
            if (!rec) { rec = {}; originals.set(node, rec); touched.add(new WeakRef(node)); }
            rec[key] = { original: value, translated };
        };

        const translateTextNode = (node) => {
            const parent = node.parentElement;
            if (!parent || SKIP_TAGS.has(parent.tagName) || parent.isContentEditable) return;
            const rec = originals.get(node);
            if (rec?.text && node.nodeValue !== rec.text.translated) delete rec.text;
            const translated = translateLiteral(node.nodeValue);
            if (translated !== null && translated !== node.nodeValue) {
                remember(node, "text", node.nodeValue, translated);
                node.nodeValue = translated;
            }
        };
        const translateElementAttrs = (el) => {
            for (const attr of ATTRS) {
                const value = el.getAttribute?.(attr);
                if (!value) continue;
                const rec = originals.get(el);
                if (rec?.[attr] && value !== rec[attr].translated) delete rec[attr];
                const translated = translateLiteral(value);
                if (translated !== null && translated !== value) {
                    remember(el, attr, value, translated);
                    el.setAttribute(attr, translated);
                }
            }
        };
        const walk = (root) => {
            if (!root) return;
            if (root.nodeType === Node.TEXT_NODE) { translateTextNode(root); return; }
            if (root.nodeType !== Node.ELEMENT_NODE) return;
            if (SKIP_TAGS.has(root.tagName)) return;
            translateElementAttrs(root);
            const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
            let n = tw.nextNode();
            while (n) {
                if (n.nodeType === Node.TEXT_NODE) translateTextNode(n);
                else translateElementAttrs(n);
                n = tw.nextNode();
            }
        };

        const start = () => {
            if (observer) return;
            walk(document.body);
            observer = new MutationObserver((mutations) => {
                for (const m of mutations) {
                    if (m.type === "characterData") translateTextNode(m.target);
                    else if (m.type === "attributes") translateElementAttrs(m.target);
                    else m.addedNodes.forEach(walk);
                }
            });
            observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
        };
        const stop = () => {
            if (!observer) return;
            observer.disconnect();
            observer = null;
            // Volver al español: restaurar lo que se tradujo.
            for (const ref of touched) {
                const node = ref.deref();
                const rec = node && originals.get(node);
                if (!rec) continue;
                if (rec.text && node.nodeValue === rec.text.translated) node.nodeValue = rec.text.original;
                for (const attr of ATTRS) {
                    if (rec[attr] && node.getAttribute?.(attr) === rec[attr].translated) node.setAttribute(attr, rec[attr].original);
                }
                originals.delete(node);
            }
            touched.clear();
        };
        const sync = () => (isEnglish() ? start() : stop());

        sync();
        i18n.on("languageChanged", sync);
        return () => { i18n.off("languageChanged", sync); stop(); };
    }, []);
    return null;
}
