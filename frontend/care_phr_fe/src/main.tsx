import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./phrTheme.css";

window.CARE_API_URL = import.meta.env.VITE_CARE_API_URL || "";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
