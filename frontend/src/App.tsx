
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './layouts/AppLayout';
import Dashboard from './pages/Dashboard';
import Devices from './pages/Devices';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import PrivateRoute from './components/PrivateRoute';
import Borrow from './pages/Borrow';
import Maintenance from './pages/Maintenance';
import Users from './pages/Users';
import Settings from './pages/Settings';
import ZaloGroups from './pages/ZaloGroups';
import { useAuthStore } from './store/authStore';
import Return from './pages/Return';
import UserGuide from './pages/UserGuide';
import Feedback from './pages/Feedback';

const HomeRedirect = () => {
  const { user } = useAuthStore();
  if (user?.role === 'Admin') {
    return <Navigate to="/dashboard" replace />;
  }
  return <Navigate to="/devices" replace />;
};

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        {/* Protected routes — tất cả user đã đăng nhập */}
        <Route element={<PrivateRoute />}>
          <Route path="/" element={<AppLayout />}>
            <Route index element={<HomeRedirect />} />
            <Route path="devices" element={<Devices />} />
            <Route path="borrow" element={<Borrow />} />
            <Route path="return" element={<Return />} />
            <Route path="maintenance" element={<Maintenance />} />
            <Route path="settings" element={<Settings />} />
            <Route path="guide" element={<UserGuide />} />

            {/* Chỉ Admin mới được vào Dashboard và Users */}
            <Route element={<PrivateRoute roles={['Admin', 'Management']} />}>
              <Route path="feedback" element={<Feedback />} />
            </Route>
            
            <Route element={<PrivateRoute roles={['Admin']} />}>
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="users" element={<Users />} />
              <Route path="zalo-groups" element={<ZaloGroups />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
