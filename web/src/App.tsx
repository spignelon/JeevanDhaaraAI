import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import Shell from "./components/Shell";
import { Spinner } from "./components/ui";
import Home from "./pages/Home";

const Triage = lazy(() => import("./pages/Triage"));
const Report = lazy(() => import("./pages/Report"));
const Emergency = lazy(() => import("./pages/Emergency"));
const Doctor = lazy(() => import("./pages/Doctor"));
const Call = lazy(() => import("./pages/Call"));

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="triage" element={<Triage />} />
          <Route path="report/:callId" element={<Report />} />
          <Route path="emergency" element={<Emergency />} />
          <Route path="emergency/:callId" element={<Emergency />} />
          <Route path="doctor" element={<Doctor />} />
          <Route path="call/:callId" element={<Call />} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
