import { BrowserRouter as Router, Route, Navigate } from 'react-router-dom';
import 'bootstrap/dist/css/bootstrap.min.css';
import SignIn from './pages/sign-in/page';
import AnalyticsDashboard from './pages/dashboard/analytics/page';
import ClientesPage from './pages/clientes/page';
import CreateProduct from './pages/catalogo/crear-producto/page';
import CatalogoPage from './pages/catalogo/page';
import InventarioPage from './pages/inventario/page';
import BodegasPage from './pages/bodegas/page';
import PedidosPage from './pages/pedidos/page';
import NuevoPedidoPage from './pages/pedidos/nuevo/page';
import ChatPage from './pages/chat/page';
import ConfiguracionPage from './pages/configuracion/page';
import AuthLayout from './layouts/AuthLayout';
import AdminLayout from './layouts/AdminLayout';
import PosLayout from './layouts/PosLayout';
import LicenciaGate from './components/licencia/LicenciaGate';
import AnimatedRoutes from './components/layout/AnimatedRoutes';
import AppProvidersWrapper from './components/wrappers/AppProvidersWrapper';
import { useAuthContext } from './context/useAuthContext';
import { esAdmin, rolDeSesion } from './helpers/roles';

function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuthContext();
  if (!isAuthenticated) return <Navigate to="/auth/sign-in" replace />;
  return <LicenciaGate><AdminLayout>{children}</AdminLayout></LicenciaGate>;
}

/** Punto de venta: exige sesión pero ocupa toda la pantalla, sin el menú del panel. */
function PosRoute({ children }) {
  const { isAuthenticated } = useAuthContext();
  if (!isAuthenticated) return <Navigate to="/auth/sign-in" replace />;
  return <LicenciaGate><PosLayout>{children}</PosLayout></LicenciaGate>;
}

/** Rutas solo para administradores: el asesor vuelve al inicio (el backend igual responde 403). */
function AdminRoute({ children }) {
  const { user } = useAuthContext();
  if (!esAdmin(rolDeSesion(user) ?? 'usuario')) return <Navigate to="/dashboard" replace />;
  return <ProtectedRoute>{children}</ProtectedRoute>;
}

function AppRoutes() {
  const { isAuthenticated } = useAuthContext();

  return (
    <AnimatedRoutes>
      <Route
        path="/auth/sign-in"
        element={
          !isAuthenticated ? (
            <AuthLayout>
              <SignIn />
            </AuthLayout>
          ) : (
            <Navigate to="/dashboard" replace />
          )
        }
      />
      <Route path="/dashboard" element={<ProtectedRoute><AnalyticsDashboard /></ProtectedRoute>} />
      <Route path="/clientes" element={<ProtectedRoute><ClientesPage /></ProtectedRoute>} />
      <Route path="/catalogo" element={<AdminRoute><CatalogoPage /></AdminRoute>} />
      <Route path="/ecommerce/products" element={<AdminRoute><CatalogoPage /></AdminRoute>} />
      <Route path="/catalogo/crear-producto" element={<AdminRoute><CreateProduct /></AdminRoute>} />
      <Route path="/ecommerce/products/create" element={<AdminRoute><CreateProduct /></AdminRoute>} />
      <Route path="/inventario" element={<AdminRoute><InventarioPage /></AdminRoute>} />
      <Route path="/bodegas" element={<AdminRoute><BodegasPage /></AdminRoute>} />
      <Route path="/pedidos" element={<ProtectedRoute><PedidosPage /></ProtectedRoute>} />
      <Route path="/pedidos/nuevo" element={<PosRoute><NuevoPedidoPage /></PosRoute>} />
      <Route path="/chat" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
      <Route path="/configuracion" element={<Navigate to="/configuracion/empresa" replace />} />
      <Route path="/configuracion/:seccion" element={<AdminRoute><ConfiguracionPage /></AdminRoute>} />
      <Route path="/configuracion/:seccion/:tab" element={<AdminRoute><ConfiguracionPage /></AdminRoute>} />
      <Route path="/" element={<Navigate to={isAuthenticated ? '/dashboard' : '/auth/sign-in'} replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </AnimatedRoutes>
  );
}

function App() {
  return (
    <Router>
      <AppProvidersWrapper>
        <AppRoutes />
      </AppProvidersWrapper>
    </Router>
  );
}

export default App;
