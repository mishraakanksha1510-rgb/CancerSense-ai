import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import About from "./pages/About";
import Assistant from "./pages/Assistant";
import Dataset from "./pages/Dataset";
import ImageResearch from "./pages/ImageResearch";
import Learn from "./pages/Learn";
import Methodology from "./pages/Methodology";
import ResponsibleAI from "./pages/ResponsibleAI";
import Dashboard from "./pages/Dashboard";
import Explainability from "./pages/Explainability";
import ModelComparison from "./pages/ModelComparison";
import NotFound from "./pages/NotFound";
import Predict from "./pages/Predict";
import Reliability from "./pages/Reliability";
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
        <Route path="reliability" element={<Reliability />} />
        <Route path="image-research" element={<ImageResearch />} />
        <Route path="learn" element={<Learn />} />
        <Route path="about" element={<About />} />
        <Route path="dataset" element={<Dataset />} />
        <Route path="methodology" element={<Methodology />} />
        <Route path="responsible-ai" element={<ResponsibleAI />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
