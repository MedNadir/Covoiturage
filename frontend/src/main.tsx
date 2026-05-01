
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { installDomRemoveChildGuard } from "./lib/debug/dom-guard.ts";

if (import.meta.env.DEV) {
  installDomRemoveChildGuard();
}

createRoot(document.getElementById("root")!).render(<App />);
  
