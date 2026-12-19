import { BrowserRouter as Router, Navigate, Route, Routes } from "react-router-dom";
import Apps from "./pages/PM2Apps";
import AppDetails from "./pages/AppDetails";
import Layout from "./components/Layout";
import DockerApps from "./pages/DockerApps";
import Database from "./pages/Database";
import Alerts from "./pages/Alerts";
import Home from "./pages/Home";
import Logs from "./pages/Logs"
import Login from "./pages/Login";
import { AuthProvider } from "./auth/AuthContext";
import RequireAuth from "./auth/RequireAuth";

function App() {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          <Route path="/auth/login" element={<Login />} />
          <Route element={<RequireAuth><Layout /></RequireAuth>}>
            <Route path="/" element={<Home />} />
            <Route path="/home" element={<Home />} />
            <Route path="/apps/pm2" element={<Apps />} />
            <Route path="/apps/pm2/:name" element={<AppDetails />} />
            <Route path="/apps/docker" element={<DockerApps />} />
            <Route path="/databases" element={<Database />} />
            <Route path="/alerts" element={<Alerts />} />
            <Route path="/logs" element={<Logs />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </Router>
  )
}

export default App
