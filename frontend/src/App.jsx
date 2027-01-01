import { BrowserRouter as Router, Navigate, Route, Routes } from "react-router-dom";
import Apps from "./pages/PM2Apps";
import AppDetails from "./pages/AppDetails";
import Layout from "./components/Layout";
import DockerApps from "./pages/DockerApps";
import Database from "./pages/Database";
import Nginx from "./pages/Nginx";
import NginxSiteManage from "./pages/NginxSiteManage";
import Home from "./pages/Home";
import Logs from "./pages/Logs"
import Login from "./pages/Login";
import { AuthProvider } from "./auth/AuthContext";
import RequireAuth from "./auth/RequireAuth";
import Firewall from "./pages/Firewall";
import AccessManagement from "./pages/AccessManagement";
import { ThemeProvider } from "./components/ThemeContext";

function App() {
  return (
    <Router>
      <ThemeProvider>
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
            <Route path="/nginx" element={<Nginx />} />
            <Route path="/nginx/manage/new" element={<NginxSiteManage createMode />} />
            <Route path="/nginx/manage/:name" element={<NginxSiteManage />} />
            <Route path="/logs" element={<Logs />} />
            <Route path="/firewall" element={<Firewall />} />
            <Route path="/access" element={<AccessManagement />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
      </ThemeProvider>
    </Router>
  )
}

export default App
