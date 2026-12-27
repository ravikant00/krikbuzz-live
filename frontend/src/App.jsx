import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { AdminDashboard } from './pages/AdminDashboard.jsx';
import { Home } from './pages/Home.jsx';
import { Login } from './pages/Login.jsx';
import { MatchCenter } from './pages/MatchCenter.jsx';
import { Signup } from './pages/Signup.jsx';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/matches/:id" element={<MatchCenter />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
