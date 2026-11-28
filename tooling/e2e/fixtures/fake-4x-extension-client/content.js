// As player3.0 createCustomScript does (react.element.helper.ts:7-19): a page
// script whose src is the extension's window.var.js.
const script = document.createElement("script");
script.setAttribute("type", "text/javascript");
script.setAttribute("src", chrome.runtime.getURL("window.var.js"));
(document.head ?? document.documentElement).appendChild(script);
