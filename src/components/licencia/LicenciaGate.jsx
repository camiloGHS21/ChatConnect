import { useEffect, useState } from 'react';
import { Alert } from 'react-bootstrap';
import { useAuthContext } from '@/context/useAuthContext';
import { esAdmin, rolDeSesion } from '@/helpers/roles';
import { EVENTO_LICENCIA_VENCIDA } from '@/helpers/httpClient';
import licenciaService from '@/services/licenciaService';
import PantallaLicencia from './PantallaLicencia';

const DIAS_DE_AVISO = 5;

/** Muestra la app mientras la licencia esté vigente. El backend la exige de todas formas. */
export default function LicenciaGate({ children }) {
  const { user, removeSession } = useAuthContext();
  const [estado, setEstado] = useState(null);

  useEffect(() => {
    let vivo = true;
    const vencida = () => setEstado((previo) => ({ ...previo, activa: false }));
    window.addEventListener(EVENTO_LICENCIA_VENCIDA, vencida);
    // Si no responde, la app sigue: el backend rechaza lo que corresponda.
    licenciaService.estado().then((datos) => vivo && setEstado(datos)).catch(() => {});
    return () => {
      vivo = false;
      window.removeEventListener(EVENTO_LICENCIA_VENCIDA, vencida);
    };
  }, []);

  if (estado && estado.activa === false) {
    return (
      <PantallaLicencia
        venceEn={estado.venceEn}
        puedeRenovar={esAdmin(rolDeSesion(user) ?? 'usuario')}
        onRenovada={() => window.location.reload()}
        onSalir={removeSession}
      />
    );
  }

  const porVencer = estado?.aplica && estado.diasRestantes != null && estado.diasRestantes <= DIAS_DE_AVISO;
  return (
    <>
      {porVencer && (
        <Alert variant="warning" className="rounded-0 text-center py-2 mb-0">
          Tu licencia vence en {estado.diasRestantes} {estado.diasRestantes === 1 ? 'día' : 'días'}.
        </Alert>
      )}
      {children}
    </>
  );
}
