import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import Assistant from "./pages/Assistant";
import Dashboard from "./pages/Dashboard";
import Explainability from "./pages/Explainability";
import ModelComparison from "./pages/ModelComparison";
import NotFound from "./pages/NotFound";
import Predict from "./pages/Predict";
import Reports from "./pages/Reports";
import Results from "./pages/Results";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="predict" element={<Predict />} />
        <Route path="results" element={<Results />} />
        <Route path="explain" element={<Explainability />} />
        <Route path="models" element={<ModelComparison />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="reports" element={<Reports />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
