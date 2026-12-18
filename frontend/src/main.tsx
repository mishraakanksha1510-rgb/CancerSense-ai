import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AnalysisProvider } from "./context/AnalysisContext";
import { BackendProvider } from "./context/BackendContext";
import { I18nProvider } from "./i18n";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <I18nProvider>
        <BackendProvider>
          <AnalysisProvider>
            <App />
          </AnalysisProvider>
        </BackendProvider>
      </I18nProvider>
    </BrowserRouter>
  </StrictMode>,
);
