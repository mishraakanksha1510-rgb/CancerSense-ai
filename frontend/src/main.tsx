import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AnalysisProvider } from "./context/AnalysisContext";
import { BackendProvider } from "./context/BackendContext";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <BackendProvider>
        <AnalysisProvider>
          <App />
        </AnalysisProvider>
      </BackendProvider>
    </BrowserRouter>
  </StrictMode>,
);
